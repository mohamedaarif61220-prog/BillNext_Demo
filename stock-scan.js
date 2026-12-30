// Receipts share the invoice scanner's image controls, but never use invoice posting.
const StockScan=(()=>{
  const normalize=v=>String(v||"").normalize("NFKC").trim().replace(/\s+/g," ").toUpperCase();
  function unit(value){
    const text=normalize(value).replace(/\.$/,"");
    const synonyms={PC:"PCS",PIECE:"PCS",PIECES:"PCS",NOS:"PCS",NO:"PCS",BAGS:"BAG",BOXES:"BOX",
      KG:"KGS",KILOGRAM:"KGS",KILOGRAMS:"KGS",PACKET:"PKT",PACKETS:"PKT",PKTS:"PKT",
      CARTON:"CTN",CARTONS:"CTN",L:"LTR",LITRE:"LTR",LITRES:"LTR",LITER:"LTR",LITERS:"LTR",
      JARS:"JAR",PAIRS:"PAIR",SETS:"SET"};
    return Ledger.units.includes(text)?text:Object.hasOwn(synonyms,text)?synonyms[text]:"";
  }
  function exact(products,l){
    const code=normalize(l.code),name=normalize(l.name);
    if(l.uncertain||(!code&&!name))return "";
    const matches=products.filter(i=>(!code||normalize(i.code)===code)&&(!name||normalize(i.name)===name));
    if(matches.length!==1||l.unit&&unit(l.unit)!==matches[0].unit)return "";
    return String(matches[0].id);
  }
  function quantity(s,u){
    if(!/^(?:\d+|\d*\.\d{1,3})$/.test(s))throw Error("Check the quantity. Enter up to three decimals.");
    return Ledger.stockUnits(Number(s),u);
  }
  function editor(){
    let serial=0, submitting=false;
    const products=db.items.filter(i=>i.type!=="Service");
    function build(out){
      const review=$("#scanReview");
      const ok=/^\d{4}-\d{2}-\d{2}$/.test(out.date)&&!isNaN(Date.parse(out.date))&&new Date(out.date).toISOString().slice(0,10)===out.date;
      review.innerHTML=`
        <h2>Review stock additions</h2>
        <p>Enter quantities received, not the total already in stock. Check each product and pack size. Existing prices and tax rates stay unchanged.</p>
        ${out.notes?'<div class="alert alert-warning">'+esc(out.notes)+'</div>':""}
        <div class="scanPair">${input("Date received","receiptDate",ok?out.date:today(),"date","required")}
        ${input("Reference","receiptNote",out.number,"text",'maxlength="120" placeholder="Optional"')}</div>
        <label class="stockCheck"><input type="checkbox" id="onlyFresh"> New items only · skip matched products</label>
        <div id="scanRows"></div>
        <button type="button" id="stockExtra" class="text-link">+ Add missed row</button>
        <div id="scanSum" role="status"></div>
        <label class="scanConfirm"><input type="checkbox" id="checkedStock" required> I checked the products, units and quantities to add.</label>`;
      out.lines.forEach(add);
      $("#stockExtra").onclick=()=>{
        if($$(".stockRow").length>=100)return showError(Error("Review up to 100 rows at a time."));
        add({});refresh();$("#scanRows").lastElementChild.scrollIntoView({block:"nearest"});
      };
      review.oninput=review.onchange=e=>{if(e.target.id!=="checkedStock")refresh()};
      refresh();
    }
    function add(l){
      const n=++serial, row=document.createElement("section");
      row.dataset.row=n;row.dataset.unit=l.unit||"";
      row.className="scanRow stockRow";
      const list=BillScan.choices(products,l.name||l.code,true);
      list.splice(2,0,["skip","Skip this row"]);
      const details=[l.code,l.quantity,l.unit].filter(Boolean).join(" · ");
      row.innerHTML=`
        <div class="scanHeading"><b>${esc(l.name||"Check item name")}</b><button type="button" class="text-link">Remove</button></div>
        <div class="hint">${l.uncertain?"Unclear reading · ":""}${esc(details)}</div>
        ${select("Match product","product"+n,list,exact(products,l))}
        <div class="scanNew" hidden>
        ${input("New product name","newName"+n,l.name,"text",'maxlength="120"')}
        <div class="scanPair">
          ${input("Item code","newCode"+n,l.code,"text",'maxlength="32" placeholder="Automatic"')}
          ${select("Unit","newUnit"+n,[["","Choose unit"],...units],unit(l.unit))}
          ${input("Purchase price (₹)","cost"+n,l.rate,"text",'inputmode="decimal" placeholder="Optional"')}
          ${input("Sales price incl. GST (₹)","salePrice"+n,"","text",'inputmode="decimal" placeholder="Optional"')}
          ${input("GST (%)","tax"+n,l.gst,"text",'inputmode="decimal" placeholder="0 if none"')}
          ${input("HSN","hsn"+n,l.hsn,"text",'inputmode="numeric" maxlength="8" placeholder="Optional"')}
        </div></div>
        <div class="scanBase" hidden>${input("Current stock before this delivery","start"+n,"","text",'inputmode="decimal" placeholder="Untracked · enter counted stock"')}</div>
        <div class="scanQty">${input("Quantity to add","count"+n,l.quantity,"text",'inputmode="decimal"')}</div>
        <label class="stockCheck unitWarning" hidden><input type="checkbox" name="converted${n}"> I checked the quantity in the selected unit.</label>
        <div class="hint scanFeedback"></div>`;
      row.querySelector("button").onclick=()=>{row.remove();refresh()};
      $("#scanRows").append(row);
    }
    function collect(){
      const el=$("#modform").elements,seen=new Set(),codes=new Set(),lines=[];
      let skipped=0,errors=0,freshCount=0;
      for(const row of $$(".stockRow")){
        const n=row.dataset.row,v=name=>el[name+n].value.trim(),selected=v("product");
        const fresh=selected==="new",item=key(products,+selected);
        const skip=selected==="skip"||!!(item&&$("#onlyFresh").checked);
        const u=fresh?v("newUnit"):item?.unit,base=item?.stock===null;
        const convert=!!(u&&row.dataset.unit&&unit(row.dataset.unit)!==u);
        row.querySelector(".scanNew").hidden=skip||!fresh;
        row.querySelector(".scanBase").hidden=skip||!base;
        row.querySelector(".scanQty").hidden=skip;
        row.querySelector(".unitWarning").hidden=skip||!convert;
        row.classList.toggle("stockSkip",skip);
        const out=row.querySelector(".scanFeedback");
        out.classList.remove("text-danger","repeat");
        if(skip){out.textContent="Skipped · no change";skipped++;continue}
        try{
          if(!item&&!fresh)throw Error("Choose an existing product, create one or skip this row.");
          if(!u)throw Error("Choose the receiving unit.");
          const line={item:fresh?null:item.id,unit:u,units:quantity(v("count"),u)};
          let current=item?.stock??0;
          if(fresh){
            const moneyField=k=>{
              const s=v(k);
              if(!s)return null;
              const amount=BillScan.paise(s);
              if(amount===null||amount>999999999)throw Error("Check the price. Use at most two decimals.");
              return amount;
            };
            Object.assign(line,{name:v("newName"),code:v("newCode"),buy:moneyField("cost"),sell:moneyField("salePrice"),
              gst:BillScan.paise(v("tax")),hsn:v("hsn")});
            if(!line.name)throw Error("Enter a product name.");
            if(db.items.some(i=>normalize(i.name)===normalize(line.name)))throw Error("This name already exists. Choose the saved product.");
            if(line.gst===null||line.gst>10000)throw Error("Enter GST from 0 to 100%, including 0 if none.");
            if(line.hsn&&!/^\d{4,8}$/.test(line.hsn))throw Error("Check the HSN code or clear it.");
            const code=normalize(line.code);
            if(code&&(codes.has(code)||db.items.some(i=>normalize(i.code)===code)))throw Error("Item code already used. Select the product or correct the code.");
            if(code)codes.add(code);
          }
          if(base){
            if(!/^-?\d+(?:\.\d{1,3})?$/.test(v("start")))throw Error("Enter stock before this delivery to start tracking.");
            line.current=current=Math.round(Number(v("start"))*1000);
          }
          if(convert&&!el["converted"+n].checked)throw Error("Photo unit differs. Enter quantity in "+u+" and confirm the conversion.");
          const identity=fresh?"new:"+normalize(line.name):line.item;
          if(seen.has(identity))throw Error("Repeated item. Combine the quantities in one row and remove the other.");
          seen.add(identity);
          const next=current+Math.round(line.units*1000);
          out.textContent=(fresh?"New item":"Existing")+" · "+qty(current)+" + "+qty(line.units*1000)+" → "+qty(next)+" "+u;
          if(item&&db.receipts.some(r=>r.item===item.id&&r.date===el.receiptDate.value&&r.units===line.units)){
            out.textContent+=" · Possible repeat";out.classList.add("repeat");
          }
          if(fresh)freshCount++;
          lines.push(line);
        }catch(e){errors++;out.textContent=e.message;out.classList.add("text-danger")}
      }
      const summary=lines.length+" products · "+freshCount+" new · "+(lines.length-freshCount)+" existing · "+skipped+" skipped";
      $("#scanSum").textContent=summary+(errors?" · "+errors+" to check":"");
      return {summary,errors,data:{lines,date:el.receiptDate.value,note:el.receiptNote.value.trim()}};
    }
    function refresh(){
      $("#checkedStock").checked=false;
      for(const row of $$(".stockRow")){
        const el=$("#modform").elements,n=row.dataset.row;
        const choice=el["product"+n].value;
        if(row.dataset.lastChoice!==choice&&row.dataset.lastChoice!==undefined)el["start"+n].value="";
        row.dataset.lastChoice=choice;
        const stamp=[choice,el["count"+n].value,el["newUnit"+n].value].join("|");
        if(stamp!==row.dataset.stamp){el["converted"+n].checked=false;row.dataset.stamp=stamp}
      }
      $("#form-error").hidden=true;
      collect();
    }
    async function apply(){
      if(submitting||busy||!$("#checkedStock")?.checked)return;
      const {summary,errors,data}=collect();
      if(errors||!data.lines.length)throw Error("Resolve highlighted rows and include at least one product.");
      const preview=Ledger.change(raw,{action:"scannedStock",data:{...data,allowRepeat:true}}).result;
      const warning=preview.duplicates.length?"Possible duplicate delivery for "+preview.duplicates.join(", ")+". Add these quantities again?":"Add these quantities to inventory?";
      if(!confirm(summary+"\n\n"+warning))return;
      data.allowRepeat=preview.duplicates.length>0;
      submitting=true;
      try{
        tableState={};
        await save({action:"scannedStock",data},"Stock updated for "+data.lines.length+" products");
      }finally{submitting=false}
    }
    return {build,apply};
  }
  return {editor,exact,quantity,unit};
})();
