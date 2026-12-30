// A scan is an unposted draft. Only the owner's existing Generate Bill flow writes records.
const BillScan = (() => {
  const normal = s => String(s||"").normalize("NFKC").toLowerCase().replace(/\s+/g," ").trim();
  function match(rows, text) {
    const q=normal(text);
    if(!q)return "";
    const exact=rows.filter(r=>normal(r.name)===q || normal(r.code)===q);
    return exact.length===1?String(exact[0].id):"";
  }
  function choices(rows,text,product) {
    const words=normal(text).split(/[^\p{L}\p{N}\p{M}]+/u).filter(Boolean);
    const score=r=>words.reduce((n,w)=>n+Number(normal(r.name).includes(w)),0);
    const list=[...rows].sort((a,b)=>score(b)-score(a)||a.name.localeCompare(b.name));
    return [["","Choose a match…"],["new",product?"+ Create new item":"+ Create new customer"],
      ...list.map(r=>[r.id,r.name+" · "+(product?r.code+" · "+r.unit+" · "+r.gst/100+"%":r.mobile||"#"+r.id)])];
  }
  function paise(v) {
    const m=/^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(String(v).trim());
    return m?Number(m[1])*100+Number((m[2]||"").padEnd(2,"0")):null;
  }
  function rowMath(q,r,a) {
    const count=/^\d+$/.test(q)?Number(q):0;
    const rate=paise(r), amount=paise(a);
    if(count<1||count>9000)return {error:"Enter a whole quantity from 1 to 9,000."};
    if(rate===null||rate>999999999)return {error:"Check the unit rate. Use at most two decimals."};
    const value=count*rate;
    if(a!==""&&amount!==value)return {error:"Quantity × rate is "+money(value)+". Check the written amount."};
    return {value,count,rate};
  }
  async function compress(file,rotation) {
    if(!file.size||file.size>25000000)throw Error("Choose a photo up to 25 MB.");
    // Decode the file directly. Use a fallback decoder on older phones.
    let image;
    if(typeof createImageBitmap==="function"){
      try{ image=await createImageBitmap(file); }catch{ /* Try the browser image decoder below. */ }
    }
    if(!image){
      const src=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result);
        reader.onerror=reader.onabort=()=>reject(Error("Cannot read this file. Download the photo to your phone and choose it again."));
        reader.readAsDataURL(file);
      });
      image=new Image();
      await new Promise((resolve,reject)=>{
        image.onload=resolve;
        image.onerror=()=>reject(Error("Unsupported or damaged image. Choose a JPEG, PNG or a screenshot of the photo."));
        image.src=src;
      });
    }
    try{
      const canvas=document.createElement("canvas"), ctx=canvas.getContext("2d");
      for(const side of [2048,1760,1500,1280,1024]){
        const factor=Math.min(1,side/Math.max(image.width,image.height));
        const w=Math.max(1,Math.round(image.width*factor)),h=Math.max(1,Math.round(image.height*factor));
        canvas.width=rotation%2?h:w;
        canvas.height=rotation%2?w:h;
        ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rotation*Math.PI/2);
        ctx.drawImage(image,-w/2,-h/2,w,h);
        const data=canvas.toDataURL("image/jpeg",side >= 1760 ? .83 : .78);
        if(data.startsWith("data:image/jpeg;base64,")&&data.length<1050000)return data;
      }
      throw Error("Crop the bill and try again.");
    }finally{image.close?.()}
  }
  function open(mode="invoice") {
    const stock=mode==="stock", stockEditor=stock?StockScan.editor():null;
    const readLabel=stock?"Read stock":"Read bill";
    const original=draft;
    if(!stock&&(original.kind!=="sale"||original.old))return;
    const form=$(stock?"#stockform":"#billform"), f=form.elements;
    const replacing=!stock&&!!(draft.lines.length||$("#partysearch").value||$("#itemsearch").value||f.ship.value||Number(f.paid.value)||f.billno.value!==ref({kind:"sale",number:db.settings.sale})||f.date.value!==today()||f.due.value!==later(today()));
    modal(stock?"Scan incoming stock":"Scan handwritten bill",`
      <div class="scanChoose">
        <p>${stock?"Take a photo of one handwritten or printed delivery list or supplier bill. Include item names, units and received quantities.":"Photograph one well-lit page. Include the customer, all rows and the total."}</p>
        <div class="actions">
          <button type="button" class="btn btn-primary" id="scanCamera">${icon("Camera")}Take photo</button>
          <button type="button" class="btn btn-outline" id="scanGallery">${icon("Image")}Choose photo</button>
          <input hidden type="file" id="cameraFile" accept="image/*" capture="environment">
          <input hidden type="file" id="galleryFile" accept="image/*">
        </div>
      </div>
      <div class="scanGrid">
        <div class="scanPhoto" hidden>
          <div class="scanFrame"><img alt="Photographed bill"></div>
          <div class="actions"><button type="button" class="text-link" id="scanRotate">Rotate</button>
          <button type="button" class="text-link" id="scanZoom">Zoom in</button></div>
        </div>
        <div id="scanReview" hidden></div>
      </div>
      <div id="scanConsent">
      <button type="button" class="btn btn-light" id="exampleScan">Try a sample without uploading</button>
      <label class="field"><span>Demo code for live scanning</span>
      <input class="form-control" id="demoCode" type="password" autocomplete="off" placeholder="Ask the presenter for a code"></label><p class="hint">${readLabel} sends this photo to Google Gemini for recognition. Billnest does not save the photo. Use fictional documents only. Never enter your Gemini API key here.</p>
      <button type="button" id="scanRead" class="btn btn-primary" disabled>${icon("ScanLine")}${readLabel}</button></div>
      <p id="scanStatus" role="status"></p>`, stock?stockEditor.apply:apply, stock?"Update stock":replacing?"Replace draft":"Use in invoice");
    const dlg=$("#dialog"), review=$("#scanReview"), photo=$(".scanPhoto"),
      img=$(".scanPhoto img"), read=$("#scanRead"), status=$("#scanStatus"), footer=$(".dialogfoot");
    dlg.classList.add("scanDialog");
    footer.hidden=true;
    let file,rotation=0,data="",token=0,seq=0,controller,scanned;
    const alive=()=>dlg.isConnected&&draft===original&&form.isConnected;
    dlg.addEventListener("close",()=>controller?.abort(),{once:true});
    const message=(v,err=false)=>{status.textContent=v;status.classList.toggle("text-danger",err)};
    for(const [btn,field] of [["#scanCamera","#cameraFile"],["#scanGallery","#galleryFile"]]){
      const input=$(field);
      $(btn).onclick=()=>{input.value="";input.click()};
      input.onchange=()=>{if(input.files[0]){file=input.files[0];rotation=0;prepare()}};
    }
    async function prepare(){
      const t=++token;
      read.disabled=true;photo.hidden=true;data="";
      message("Preparing photo…");
      try{
        const result=await compress(file,rotation);
        if(!alive()||t!==token)return;
        img.src=data=result;photo.hidden=false;read.disabled=false;message("");
      }catch(e){if(t===token)message(e.message,true)}
    }
    $("#scanRotate").onclick=()=>{rotation=(rotation+1)%4;prepare()};
    $("#scanZoom").onclick=e=>{e.currentTarget.textContent=img.classList.toggle("enlarged")?"Zoom out":"Zoom in"};
    $("#exampleScan").onclick=()=>{
      if(read.disabled && controller && !controller.signal.aborted)return;
      ++token;
      const common={date:today(),number:"",notes:"Practice example · No photo was sent. These are sample values."};
      const out=stock?{...common,kind:"stock",lines:[{name:"Notebook",code:"ITM001",unit:"PCS",quantity:"10"},{name:"Blue Pen",code:"ITM002",unit:"PCS",quantity:"5"}]}:
        {...common,party:"Sample Customer",ship:"",total:"165",lines:[{name:"Notebook",unit:"PCS",quantity:"2",rate:"60",amount:"120"},{name:"Blue Pen",unit:"PCS",quantity:"3",rate:"15",amount:"45"}]};
      scanned=out;
      if(stock)stockEditor.build(out);else build(out);
      $(".scanChoose").hidden=$("#scanConsent").hidden=photo.hidden=true;
      review.hidden=footer.hidden=false;
      message("");dlg.scrollTop=0;
    };
    read.onclick=async()=>{
      if(!data||read.disabled)return;
      const code=$("#demoCode").value.trim();
      if(!/^[!-~]{12,128}$/.test(code))return message("Enter the presenter’s demo code or try the free sample.",true);
      controller=new AbortController();
      const timeout=setTimeout(()=>controller.abort(),210000);
      const started=Date.now();
      const progress=setInterval(()=>{
        if(!alive())return;
        const seconds=Math.floor((Date.now()-started)/1000);
        message((seconds<20?"Sending and reading the photo":"Still waiting for the scan")+" · "+seconds+"s. Keep this window open.");
      },1000);
      const controls=[read,$("#exampleScan"),$("#scanRotate"),$("#scanCamera"),$("#scanGallery")];
      controls.forEach(b=>b.disabled=true);
      message(stock?"Reading stock items and quantities…":"Reading handwriting and amounts…");
      try{
        const res=await fetch("/api/scan",{method:"POST",redirect:"error",signal:controller.signal,
          headers:{"Content-Type":"application/json","X-Billnest-Request":"1","X-Demo-Code":code},body:JSON.stringify({...(stock?{kind:"stock"}:{}),image:data.split(",")[1]})});
        const out=await res.json().catch(()=>({}));
        if(!res.ok&&!out.error)throw Error("Vercel scan failed (HTTP "+res.status+"). Check function logs. Request "+(res.headers.get("x-vercel-id")||"ID unavailable"));
        if(!alive())return;
        if(!res.ok||!out.lines?.length)throw Error(out.error||"Could not read the page. Check your connection or retake the photo.");
        scanned=out;
        if(stock){
          if(out.kind!=="stock")throw Error("Deploy the updated scan function and try again.");
          stockEditor.build(out);
        } else build(out);
        $(".scanChoose").hidden=$("#scanConsent").hidden=$("#scanRotate").hidden=true;
        review.hidden=footer.hidden=false;
        dlg.classList.add("reviewing");dlg.scrollTop=0;
        message("");
      }catch(e){if(alive())message(e.name==="AbortError"?"Scan timed out. No records were changed. Check Vercel function logs.":e.message,true)}
      finally{clearInterval(progress);clearTimeout(timeout);controls.forEach(b=>b.disabled=false)}
    };
    function build(s){
      const date=/^\d{4}-\d\d-\d\d$/.test(s.date)&&!isNaN(Date.parse(s.date))&&new Date(s.date).toISOString().slice(0,10)===s.date?s.date:f.date.value;
      let no=f.billno.value;
      try{const n=parseBillNumber(s.number,"sale");if(!db.bills.some(b=>b.kind==="sale"&&b.number===n))no=ref({kind:"sale",number:n})}catch{}
      review.innerHTML=`
        <p class="hint">Check every row against the photo. Rates must include GST. Discounts and additional charges are not applied automatically.</p>
        ${s.notes?'<div class="alert alert-warning">'+esc(s.notes)+'</div>':""}
        <p><b>Party on paper</b> · ${esc(s.party||"Unreadable")}</p>
        ${select("Bill to", "matchParty",choices(db.parties,s.party,false),match(db.parties,s.party),"required")}
        <div id="customerNew">${input("New customer name","customerName",s.party,"text",'maxlength="120"')}</div>
        <div class="scanPair">${input("Bill date","scanDate",date,"date","required")}${input("Bill number","scanNumber",no,"text",'required maxlength="13"')}</div>
        <div class="hint">Photo · ${esc(s.date||"No date")} · ${esc(s.number||"No number")}. Check the proposed date and unused number.</div>
        ${input("Ship to","scanShip",s.ship,"text",'maxlength="120" placeholder="Same as customer"')}
        <div id="scanRows"></div>
        <button type="button" id="scanAdd" class="text-link">+ Add missed row</button>
        ${input("Written total (₹)","writtenTotal",s.total,"text",'inputmode="decimal" placeholder="Leave empty if absent"')}
        <div id="scanSum" aria-live="polite"></div>
        <p class="hint">New customers and items are saved on Generate Bill. New products start with untracked stock. Enter payment in the invoice.</p>
        ${replacing?'<p class="alert alert-warning">Applying this scan replaces the current unsaved draft, including payment details.</p>':""}
        <label class="scanConfirm"><input type="checkbox" required id="scanConfirmed"> I checked the names, units, rates, GST and totals against the photo.</label>`;
      for(const l of s.lines)add(l);
      $("#scanAdd").onclick=()=>{add({});refresh();$("#scanRows").lastElementChild.scrollIntoView({block:"nearest"})};
      review.oninput=review.onchange=e=>{if(e.target.id!=="scanConfirmed")refresh()};
      refresh();
    }
    function add(l) {
      const box=document.createElement("section"), id=++seq;
      box.className="scanRow";
      const rawRate=l.rate||"",q=l.quantity||"",a=l.amount||"",amount=paise(a);
      const calculated=!rawRate&&amount!==null&&/^\d+$/.test(q)&&Number(q)>0&&amount%Number(q)===0;
      const rate=calculated?String(amount/Number(q)/100):rawRate;
      const name=l.name||"";
      box.innerHTML=`<div class="scanHeading"><b>${esc(name||"Unnamed item")}</b><button type="button" class="text-link">Remove</button></div>
        <div class="hint">${l.uncertain?"Unclear handwriting · ":""}${esc(l.unit||"")}${calculated?" · Rate calculated from amount ÷ quantity":""}</div>
        ${select("Item", "match"+id, choices(db.items,name,true),match(db.items,name),"required")}
        <div class="scanNew">${input("New item name","name"+id,name,"text",'maxlength="120"')}
          <div class="scanPair">${select("Unit","unit"+id,[["","Select"],...units],String(l.unit||"").toUpperCase())}
          ${input("GST (%)","gst"+id,"","text",'inputmode="decimal" placeholder="Enter 0 if none"')}</div></div>
        <div class="scanTriplet">${input("Quantity","qty"+id,q,"text",'inputmode="numeric" required')}
          ${input("Rate (₹)","rate"+id,rate,"text",'inputmode="decimal" required')}
          ${input("Amount (₹)","amount"+id,a,"text",'inputmode="decimal" placeholder="Optional"')}</div>
        <div class="hint scanFeedback"></div>`;
      box.dataset.seq=id;
      box.querySelector("button").onclick=()=>{box.remove();refresh()};
      $("#scanRows").append(box);
    }
    function refresh(){
      $("#scanConfirmed").checked=false;
      const el=$("#modform").elements, newParty=el.matchParty.value==="new";
      $("#customerNew").hidden=!newParty;
      el.customerName.disabled=!newParty;
      el.customerName.required=newParty;
      let sum=0,valid=true,lines=[];
      for(const box of $$(".scanRow")){
        const id=box.dataset.seq,v=k=>el[k+id].value.trim(),fresh=v("match")==="new";
        box.querySelector(".scanNew").hidden=!fresh;
        const item=key(db.items,+v("match"));
        const {count,rate,value,error}=rowMath(v("qty"),v("rate"),v("amount"));
        let issue=error;
        if(!fresh&&!item)issue="Select an item or create one.";
        if(fresh&&(!v("name")||!v("unit")||paise(v("gst"))===null||paise(v("gst"))>10000))issue="Enter item name, unit and GST from 0 to 100%.";
        if(fresh&&db.items.some(i=>normal(i.name)===normal(v("name"))))issue="Choose the existing item.";
        if((item?.free||fresh&&/\bFREE\b/i.test(v("name")))&&rate!==0)issue="Free items need a zero rate.";
        const feedback=box.querySelector(".scanFeedback");
        feedback.classList.toggle("text-danger",!!issue);
        feedback.textContent=issue||("Line total "+money(value)+(item?.sell!=null&&rate!==item.sell?" · Saved rate "+money(item.sell):""));
        if(issue){valid=false;continue}
        sum+=value;
        lines.push({item:item?.id??-Number(id),name:item?.name??v("name"),unit:item?.unit??v("unit"),
          free:item?.free??false,qty:count*1000,price:rate,gst:item?.gst??paise(v("gst"))});
      }
      const total=el.writtenTotal.value.trim();
      const mismatch=total!==""&&paise(total)!==sum;
      $("#scanSum").textContent=!valid?"Check the highlighted rows.":!lines.length?"Add at least one row.": "Calculated total "+money(sum)+(mismatch?" · Does not match the written total. Correct the figures.":total?" · Matches written total":" · No written total to compare");
      $("#scanSum").classList.toggle("text-danger",!valid||mismatch||!lines.length);
      return valid&&!mismatch&&lines.length?lines:null;
    }
    function apply(vals){
      if(!alive()||!scanned||!$("#scanConfirmed").checked)throw Error("Review the bill before continuing.");
      const lines=refresh();
      if(!lines)throw Error("Resolve missing rows and amount differences before continuing.");
      const party=vals.matchParty==="new"?{id:-1,name:vals.customerName.trim()}:key(db.parties,+vals.matchParty);
      if(!party?.name)throw Error("Choose or enter a customer.");
      if(party.id===-1&&db.parties.some(p=>normal(p.name)===normal(party.name)))throw Error("Select the existing customer.");
      const number=parseBillNumber(vals.scanNumber,"sale");
      if(db.bills.some(b=>b.kind==="sale"&&b.number===number))throw Error("This bill number is already in use.");
      if(db.bills.some(b=>b.kind==="sale"&&b.party===party.id&&b.date===vals.scanDate&&b.amount===totals(lines).amount) &&
        !confirm("An invoice with this customer, date and total already exists. Continue with a separate bill?"))return;
      const due=later(vals.scanDate);
      chooseParty(party);
      draft.newParty=party.id===-1?party.name:null;
      draft.lines=lines;draft.current=null;
      draft.reviewedTotal=totals(lines).amount;
      $("#itemsearch").value="";$("#itemlist").hidden=true;
      $("#linehint").textContent="Photo reviewed. Check payment and due date before generating the bill.";
      f.lineqty.value=1;f.lineprice.value="";f.lineprice.readOnly=false;
      f.ship.value=vals.scanShip.trim()||party.name;
      f.billno.value=ref({kind:"sale",number});f.billno.setCustomValidity("");
      f.date.value=vals.scanDate;f.due.value=due;f.paid.value=0;f.account.value="cash";
      $("#page-error").hidden=true;
      showLines();closeModal();
      toast("Draft ready. Review and generate the bill.");
    }
  }
  return {open,match,rowMath,paise,choices};
})();
