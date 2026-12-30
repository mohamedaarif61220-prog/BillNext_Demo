"use strict";
const accountName = (a) => (a === "cash" ? "Cash" : "Bank");
function cashPage() {
  let account = parts[1],
    all = db.moves
      .filter((m) => !account || account === "all" || m.account === account)
      .sort(byDate);
  return (
    head(
      "Cash & Bank",
      button("Money out", "entry:out", "Minus", "outline") + button("Money in", "entry:in", "Plus"),
    ) +
    cards(
      metric("Cash balance", money(db.accounts.cash), "Banknote", "green", "", "go:cash/cash"),
      metric("Bank balance", money(db.accounts.bank), "Landmark", "blue", "", "go:cash/bank"),
      metric(
        "Total balance",
        money(db.accounts.cash + db.accounts.bank),
        "Wallet",
        "purple",
        "",
        "go:cash",
      ),
    ) +
    grid(
      all,
      [
        ["Date", "date", (x) => dateText(x.date)],
        ["Description", "name"],
        ["Type", (m) => names[m.kind]],
        ["Account", (m) => accountName(m.account)],
        ["Money in", "delta", (m) => (m.delta > 0 ? money(m.delta) : "—"), "end text-green"],
        [
          "Money out",
          (m) => -m.delta,
          (m) => (m.delta < 0 ? money(-m.delta) : "—"),
          "end text-red",
        ],
        [
          "Actions",
          null,
          (m) =>
            m.source === "bills"
              ? link(ref(m), "go:preview/" + m.id)
              : actions("entries", m, "editentry:" + m.id),
          "end",
        ],
      ],
      {
        placeholder: "Search transactions",
        filter: filterBy([["all", "All accounts"], ...accountOptions], "cash/", account),
      },
    )
  );
}
function expensesPage() {
  const rows = db.entries.filter((e) => e.kind === "expense").sort(byDate);
  return (
    head("Expenses", button("Add expense", "entry:expense", "Plus")) +
    cards(
      metric(
        "Total expenses",
        money(sum(rows, (e) => e.amount)),
        "Wallet",
        "purple",
        count(rows.length, "expense"),
      ),
      metric(
        "Today",
        money(
          sum(
            rows.filter((e) => e.date === today()),
            (e) => e.amount,
          ),
        ),
        "CalendarDays",
        "blue",
      ),
      metric(
        "This month",
        money(
          sum(
            rows.filter((e) => e.date.startsWith(today().slice(0, 7))),
            (e) => e.amount,
          ),
        ),
        "CalendarRange",
        "orange",
      ),
    ) +
    grid(
      rows,
      [
        ["Date", "date", (e) => dateText(e.date)],
        ["Description", "note"],
        ["Account", (e) => accountName(e.account)],
        ["Amount", "amount", (e) => money(e.amount), "end"],
        ["Actions", null, (e) => actions("entries", e, "editentry:" + e.id), "end"],
      ],
      { placeholder: "Search expenses" },
    )
  );
}
function ledgerRows(p) {
  let balance = p.opening;
  let rows = db.bills
    .filter((b) => b.party === p.id && !b.recordOnly)
    .map((b) => ({
      date: b.date,
      desc: ref(b) + " · " + names[b.kind],
      change: sign(b.kind) * b.amount,
      amount: -sign(b.kind) * b.paid,
      bill: b.id,
    }));
  rows.push(
    ...db.entries
      .filter((e) => e.party === p.id)
      .map((e) => ({
        date: e.date,
        desc:
          names[e.kind] +
          (e.bill ? " · " + ref(key(db.bills, e.bill)) : "") +
          (e.note ? " · " + e.note : ""),
        change: 0,
        amount: e.kind === "receive" ? -e.amount : e.amount,
        entry: e.id,
      })),
  );
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return [
    { date: "", desc: "Opening balance", balance, change: 0, amount: 0 },
    ...rows.map((r) => ({ ...r, balance: (balance += r.change + r.amount) })),
  ];
}
function ledgerTable(p, from = "", to = "") {
  let rows = ledgerRows(p);
  if (from) {
    const prior = rows.filter((r) => r.date < from).at(-1);
    rows = [{ ...rows[0], balance: prior.balance }, ...rows.filter((r) => r.date >= from)];
  }
  return grid(
    rows.filter((r) => !to || r.date <= to),
    [
      ["Date", "date", (r) => (r.date ? dateText(r.date) : "—")],
      ["Description", "desc", (r) => (r.bill ? link(r.desc, "go:preview/" + r.bill) : esc(r.desc))],
      ["Bill value", "change", (r) => (r.change ? money(r.change) : "—"), "end"],
      ["Payment effect", "amount", (r) => (r.amount ? money(r.amount) : "—"), "end"],
      ["Balance", "balance", (r) => balanceTag(r.balance), "end"],
      [
        "Actions",
        null,
        (r) => (r.entry ? actions("entries", r, "editentry:" + r.entry) : ""),
        "end",
      ],
    ],
    { placeholder: "Search ledger" },
  );
}
function ledgerPage() {
  let p = key(db.parties, +parts[1]);
  if (!p) return empty("Party not found");
  return (
    head(
      p.name,
      button("Edit party", "party:" + p.id, "Pencil", "outline") +
        button("WhatsApp", "remind:" + p.id, "MessageCircle", "outline") +
        button("Payment in", "ledgerpay:receive", "Plus") +
        button("Payment out", "ledgerpay:pay", "Minus", "outline"),
      [p.type, p.category, p.mobile].filter(Boolean).join(" · "),
    ) +
    cards(
      metric("Opening balance", money(p.opening), "BookOpen", "purple"),
      metric("To collect", money(Math.max(p.balance, 0)), "ArrowDownLeft", "green"),
      metric("To pay", money(Math.max(-p.balance, 0)), "ArrowUpRight", "red"),
    ) +
    ledgerTable(p)
  );
}
const reportTabs = [
  ["sales", "Sales"],
  ["stock", "Stock"],
  ["ledger", "Party ledger"],
  ["outstanding", "Outstanding"],
  ["gst", "GST"],
];
let reportState = { from: "", to: "", party: "" };
function reports() {
  const type = reportTabs.some(([id]) => id === parts[1]) ? parts[1] : "sales",
    s = reportState;
  const bills = db.bills
    .filter((b) => (!s.from || b.date >= s.from) && (!s.to || b.date <= s.to))
    .sort(byDate);
  let isDated = !["stock", "outstanding"].includes(type);
  let content = "";
  if (type === "ledger") {
    let p = key(db.parties, +s.party);
    content = p
      ? ledgerTable(p, s.from, s.to)
      : empty("Select a party to view its ledger", "", "BookOpen");
  } else if (type === "stock") {
    content = grid(
      db.items.filter((i) => i.type !== "Service"),
      [
        ["Item", "name"],
        ["Code", "code"],
        ["Unit", "unit"],
        ["Opening", "opening", (i) => qty(i.opening), "end"],
        ["Movement", "moved", (i) => qty(i.moved), "end"],
        ["Stock", "stock", stockTag, "end"],
        ["Selling price", "sell", (i) => money(i.sell), "end"],
        ["Purchase price", "buy", (i) => money(i.buy), "end"],
      ],
      { placeholder: "Search stock" },
    );
  } else if (type === "outstanding") {
    let { receive, owe, collect, pay } = stats();
    content =
      cards(
        metric("To collect", money(receive), "ArrowDownLeft", "green", partyCount(collect.length)),
        metric("To pay", money(owe), "ArrowUpRight", "red", partyCount(pay.length)),
      ) +
      grid(
        [...collect, ...pay],
        [
          ["Name", "name", (p) => link(p.name, "go:ledger/" + p.id)],
          ["Mobile", "mobile"],
          ["Type", "type"],
          ["Balance", "balance", (p) => balanceTag(p.balance), "end"],
          ["Actions", null, (p) => link("Remind", "remind:" + p.id), "end"],
        ],
        { sort: 3, desc: true, placeholder: "Search parties" },
      );
  } else if (type === "gst") {
    const value = (b, k) => sign(b.kind) * b[k];
    content =
      cards(
        metric(
          "Net sales tax",
          money(
            sum(
              bills.filter((b) => b.kind.startsWith("sale")),
              (b) => value(b, "tax"),
            ),
          ),
          "ReceiptText",
          "purple",
        ),
        metric(
          "Net purchase tax",
          money(
            -sum(
              bills.filter((b) => b.kind.startsWith("purchase")),
              (b) => value(b, "tax"),
            ),
          ),
          "ShoppingCart",
          "blue",
        ),
        metric("Difference", money(sum(bills, (b) => value(b, "tax"))), "Calculator", "green"),
      ) +
      grid(
        bills,
        [
          ["Bill", ref, (b) => link(ref(b), "go:preview/" + b.id)],
          ["Date", "date", (b) => dateText(b.date)],
          ["Type", (b) => names[b.kind]],
          ["Party", "customer"],
          ...[
            ["Taxable", "base"],
            ["CGST", "cgst"],
            ["SGST", "sgst"],
            ["GST", "tax"],
          ].map(([n, k]) => [n, (b) => value(b, k), (b) => money(value(b, k)), "end"]),
        ],
        { placeholder: "Search GST records" },
      );
  } else {
    let kind = type === "sales" ? "sale" : "purchase",
      list = bills.filter((b) => b.kind.startsWith(kind)),
      gross = sum(
        list.filter((b) => b.kind === kind),
        (b) => b.amount,
      ),
      returns = sum(
        list.filter((b) => b.kind !== kind),
        (b) => b.amount,
      );
    content =
      cards(
        metric("Gross amount", money(gross), "ReceiptText", "purple"),
        metric("Returns", money(returns), "Undo2", "orange"),
        metric("Net amount", money(gross - returns), "Banknote", "green"),
      ) + billList(list);
  }
  return (
    head("Reports") +
    tabs("reports", reportTabs, type) +
    (isDated
      ? `<form id="reportfilters" class="panel tools">${type === "ledger" ? select("Party", "party", partyOpts(), s.party, "required") : ""}${input("From", "from", s.from, "date")}${input("To", "to", s.to, "date")}<button class="btn btn-light" type="reset">Clear</button></form>`
      : "") +
    content
  );
}
function bindReports() {
  let f = $("#reportfilters");
  f.onchange = () => {
    let data = dataOf(f);
    if (data.from > data.to && data.to) {
      showError(Error("The end date must not precede the start."));
      return;
    }
    reportState = { ...reportState, ...data };
    tableState = {};
    render();
  };
  f.onreset = (e) => {
    e.preventDefault();
    reportState = { from: "", to: "", party: "" };
    tableState = {};
    render();
  };
  f.onsubmit = (e) => e.preventDefault();
}
function settings() {
  const s = db.settings;
  return (
    head("Settings") +
    `<form id="settingsform">
 <section class="panel editor"><h2>Business logo</h2>${logoFields()}
 <button type="button" id="saveLogo" class="btn btn-light">Save logo</button></section>
 ${signatureFields()}
 <section class="panel editor"><h2>Business details</h2><div class="fields">
 ${input("Business name", "name", s.name, "text", "required")}
 ${input("GSTIN", "gstin", s.gstin, "text", 'required maxlength="15" minlength="15"')}
 ${input("Address", "address", s.address, "text", 'required maxlength="180"', true)}
 ${input("Mobile", "mobile", s.mobile, "tel", 'required pattern="[0-9]{10}"')}
 ${input("Jurisdiction city", "city", s.city, "text", "required")}</div></section>
 <section class="panel editor"><h2>Next bill numbers</h2><div class="fields">
 ${Ledger.kinds
   .filter((k) => k.startsWith("sale"))
   .map((k) => number(names[k], k, s[k], 'min="1" required', 1))
   .join("")}</div></section>
 <section class="panel editor"><h2>Inventory and accounts</h2><div class="fields">
 ${number("Low stock threshold", "threshold", s.threshold, 'min="0" required', 1000)}
 ${number("Opening cash (₹)", "cash", s.cash, "required")}
 ${number("Opening bank balance (₹)", "bank", s.bank, "required")}</div></section>
 <button class="btn btn-primary" type="submit">${icon("Save")}Save settings</button></form>
 <section class="panel editor mt-4"><h2>Account and backups</h2>
 <p>Demo records stay in this browser. Clearing site data removes them. The first sheet shows all items with current stock alongside a separate party list. Open Items for inventory details and Bills by party for invoices. Keep the original private for restore. Older JSON backups are also supported.</p>
 <div class="actions">${button("Download backup with stock and bills", "backup", "Download", "primary")}${button("Restore backup", "restore", "Upload", "outline")}${button("Reset demo", "resetdemo", "RefreshCw", "outline")}</div></section>`
  );
}
function bindSettings() {
  bindSignature();
  const saveLogo=$("#saveLogo");
  const readLogo=bindLogo($("#settingsform .logoEditor"),$("#settingsform [name=name]"),activeLogo(),saveLogo);
  saveLogo.onclick=async()=>{
    if(busy)return;
    const logo=readLogo();
    if(logo===activeLogo())return toast("Logo already saved");
    busy=saveLogo.disabled=true;
    try {
      accept(await api({action:"logo",data:logo}));
      refreshMarks();
      toast("Logo saved");
    }catch(e){showError(e);}
    finally{busy=saveLogo.disabled=false;}
  };
  $("#settingsform").onsubmit = async (e) => {
    e.preventDefault();
    let f = dataOf(e.target);
    for (let k of Ledger.kinds) f[k] = k.startsWith("purchase") ? db.settings[k] : +f[k];
    f.threshold = toInt(f.threshold, 1000);
    f.cash = toInt(f.cash);
    f.bank = toInt(f.bank);
    try {
      if(readLogo()!==activeLogo()) f.logo=readLogo();
      await save({ action: "settings", data: f }, "Settings saved");
      $("#shopname").textContent = db.settings.name;
    } catch (err) {
      showError(err);
    }
  };
}
function download(data, name, type) {
  let url = URL.createObjectURL(new Blob([data], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function backupCounts(d) {
  return [["Parties",d.parties.length],["Items",d.items.length],["Bills",d.bills.length],
    ["Transactions",d.entries.length],["Stock additions",d.receipts?.length || 0]];
}
function checkedBackup(data) {
  if (data?.format !== "BN-1" || !data.settings || !["items","parties","bills","entries"].every(k=>Array.isArray(data[k])))
    throw Error("Choose a complete business backup, not a list export.");
  if (data.businessId !== businessId) throw Error("This backup belongs to another business.");
  if (new TextEncoder().encode(JSON.stringify(data)).length > 4000000)
    throw Error("This backup exceeds the 4 MB restore limit.");
  Ledger.change({}, {action:"restore",data});
  return data;
}
async function backupWorkbook(snapshot) {
  const wb = new ExcelJS.Workbook();
  const v = Ledger.view(snapshot), rs = n => n == null ? null : n/100;
  function sheet(name,headers,rows) {
    const sh=wb.addWorksheet(name);
    sh.columns=headers.map(()=>({width:18}));
    sh.addRows([headers,...rows]);
    sh.views=[{state:"frozen",ySplit:1}];
    sh.columns.forEach((col,i)=>col.width=Math.min(48,Math.max(16,headers[i].length+4,
      ...rows.slice(0,300).map(row=>String(row[i]??"").length+3))));
    sh.getRow(1).height=24;
    sh.getRow(1).eachCell(c=>{
      c.font={bold:true,color:{argb:"FFFFFFFF"}};
      c.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FF342675"}};
      c.alignment={vertical:"middle"};
    });
    if(rows.length) sh.autoFilter={from:{row:1,column:1},to:{row:1,column:headers.length}};
    return sh;
  }
  const grouped = new Map(v.parties.map(p=>[p.id,[]]));
  for(const bill of v.bills) grouped.get(bill.party).push(bill);
  const ordered = [...v.parties].sort((a,b)=>
    Number(!!grouped.get(b.id).length)-Number(!!grouped.get(a.id).length) ||
    a.name.localeCompare(b.name) || a.id-b.id);
  const rows=[];
  for(const p of ordered){
    const bills=grouped.get(p.id).sort((a,b)=>b.date.localeCompare(a.date)||b.number-a.number);
    if(!bills.length) rows.push([p.name,"No bills",null,null,null,null,null,null,p.mobile,p.gstin,p.id]);
    for(const b of bills){
      const lines=b.lines.map(l=>l.name+" × "+l.qty/1000+" "+l.unit);
      const label={sale:"Sale",saleReturn:"Sales return",purchase:"Purchase",purchaseReturn:"Purchase return"}[b.kind];
      rows.push([p.name,Ledger.ref(b),b.date,lines.slice(0,6).join("\n")+
        (lines.length>6?"\n+"+(lines.length-6)+" more — see Bill items":""),
        rs(b.amount),b.recordOnly?null:rs(b.amount-b.balance),b.recordOnly?null:rs(b.balance),
        label,p.mobile,p.gstin,p.id,b.customer]);
    }
  }
  const inventory = v.items.map(i=>[i.name,
    i.type==="Service"?"Service":i.stock==null?"Not set":i.stock/1000,i.unit,i.code]);
  const contacts = ordered.map(p=>[p.name,grouped.get(p.id).length,rs(p.balance)]);
  const overview = sheet("Stock and parties",
    ["Item name","Current stock","Unit","Item code","","Party name","Bills","Party balance (₹)"],
    Array.from({length:Math.max(inventory.length,contacts.length)},(_,n)=>[
      ...(inventory[n]||[null,null,null,null]),null,...(contacts[n]||[])]));
  overview.autoFilter=undefined;
  overview.views=[{state:"frozen",ySplit:1,showGridLines:false}];
  [35,17,10,16,4,34,10,20].forEach((w,i)=>overview.getColumn(i+1).width=w);
  overview.getColumn(8).numFmt="#,##0.00";
  overview.eachRow((row,n)=>{
    row.height=n===1?28:24;
    for(const col of [1,2,3,4,6,7,8]){
      const cell=row.getCell(col);
      cell.alignment={vertical:"middle",shrinkToFit:true};
      if(n===1 || n%2===0)
        cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:n===1?
          (col<5?"FF106454":"FF342675"):(col<5?"FFEAF7F2":"FFF3F5FB")}};
    }
    if(n>1)row.getCell(2).font={bold:true,color:{argb:"FF106454"}};
  });
  overview.getCell("E1").fill={type:"pattern",pattern:"none"};
  overview.getCell("A1").note="All inventory for this business. The party list is independent of the items.";
  sheet("Items",["Item","Code","Type","Category","Unit","Opening stock","Current stock","Sales price (₹)","Cost (₹)","GST %","ID","HSN"],
    v.items.map(i=>[i.name,i.code,i.type||"Product",i.category,i.unit,i.opening==null?null:i.opening/1000,i.stock==null?null:i.stock/1000,rs(i.sell),rs(i.buy),i.gst/100,i.id,i.hsn||""]));
  const byParty=sheet("Bills by party",["Party name","Bill number","Bill date","Items and quantities","Total (₹)","Paid (₹)","Balance (₹)","Type","Mobile","GSTIN","Party ID","Name on bill"],rows);
  byParty.views=[{state:"frozen",xSplit:1,ySplit:1}];
  byParty.getColumn(1).width=32;
  byParty.getColumn(4).width=46;
  for(const c of [5,6,7]) byParty.getColumn(c).numFmt='#,##0.00';
  byParty.eachRow((row,n)=>{
    if(n===1)return;
    const lines=String(row.getCell(4).value||"").split("\n");
    row.height=Math.min(405,Math.max(26,6+16*lines.reduce((a,s)=>a+Math.ceil(s.length/40),0)));
    row.eachCell({includeEmpty:true},(cell,col)=>{
      cell.alignment={vertical:"middle",wrapText:col===4||col===1};
      if(n%2===0)cell.fill={type:"pattern",pattern:"solid",fgColor:{argb:"FFF3F5FB"}};
    });
  });
  sheet("Parties",["Party","Type","Mobile","GSTIN","PAN","Email","Category","Opening (₹)","Balance (₹)","ID","Bill count","Bill numbers"],
    v.parties.map(p=>[p.name,p.type,p.mobile,p.gstin,p.pan,p.email,p.category,rs(p.opening),rs(p.balance),p.id,grouped.get(p.id).length,grouped.get(p.id).length>100?"See Bills by party":grouped.get(p.id).map(Ledger.ref).join(", ")||"No bills"]));
  sheet("Bills",["Bill number","Date","Party","Type","Ship to","Due date","Total (₹)","Paid at billing (₹)","Balance (₹)","Account","Record only"],
    v.bills.map(b=>[Ledger.ref(b),b.date,b.customer,b.kind,b.ship,b.due,rs(b.amount),rs(b.paid),rs(b.balance),b.account,b.recordOnly?"Yes":"No"]));
  sheet("Bill items",["Bill number","Party","Item","Quantity","Unit","Unit price (₹)","GST %","Item ID"],
    v.bills.flatMap(b=>b.lines.map(l=>[Ledger.ref(b),b.customer,l.name,l.qty/1000,l.unit,rs(l.price),l.gst/100,l.item])));
  const party=id=>Ledger.key(v.parties,id)?.name||"";
  sheet("Transactions",["Date","Type","Party","Bill number","Amount (₹)","Account","Notes"],
    v.entries.map(e=>[e.date,e.kind,party(e.party),e.bill?Ledger.ref(Ledger.key(v.bills,e.bill)):"",rs(e.amount),e.account,e.note]));
  sheet("Stock additions",["Date","Item","Quantity","Note"],v.receipts.map(r=>[r.date,Ledger.key(v.items,r.item).name,r.units,r.note]));
  const summary=sheet("Summary",["Business backup",snapshot.settings.name],[
    ["Business ID",businessId],["Saved at (UTC)",snapshot.savedAt],...backupCounts(snapshot),
    ["Cash (₹)",rs(v.accounts.cash)],["Bank (₹)",rs(v.accounts.bank)],
    ["Restore","Use the original file. Edits to visible sheets do not change the saved records."]]);
  summary.getColumn(2).width=84;
  summary.getRow(summary.rowCount).getCell(2).alignment={wrapText:true};
  summary.getRow(summary.rowCount).height=34;
  const payload=wb.addWorksheet("RestoreData");
  payload.state="veryHidden";
  const bytes=new TextEncoder().encode(JSON.stringify(snapshot));
  payload.addRow(["BN-1",bytes.length]);
  for(let i=0;i<bytes.length;i+=18000)
    payload.addRow([btoa(String.fromCharCode(...bytes.subarray(i,i+18000)))]);
  return wb.xlsx.writeBuffer();
}
async function readBusinessBackup(file) {
  if (/\.json$/i.test(file.name)) {
    if(file.size>4000000) throw Error("Choose a JSON backup smaller than 4 MB.");
    return checkedBackup(JSON.parse(await file.text()));
  }
  if(!/\.xlsx$/i.test(file.name)||file.size>32000000) throw Error("Choose an original Excel backup under 32 MB or an older JSON backup.");
  await loadLib("excel");
  const wb=new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const sheet=wb.getWorksheet("RestoreData");
  const size=sheet?.getCell("B1").value;
  if(sheet?.getCell("A1").value!=="BN-1" || !Number.isSafeInteger(size) || size<1 || size>4000000 || sheet.rowCount!==1+Math.ceil(size/18000))
    throw Error("Missing or incomplete backup. Choose the original downloaded file.");
  const bytes=new Uint8Array(size);
  let offset=0;
  for(let row=2;row<=sheet.rowCount;row++){
    const part=atob(sheet.getCell(row,1).value);
    for(let j=0;j<part.length;j++)bytes[offset++]=part.charCodeAt(j);
  }
  if(offset!==size) throw Error("Incomplete backup.");
  return checkedBackup(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)));
}
async function backup() {
  const controls=$$('[data-do="backup"]');
  controls.forEach(b=>b.disabled=true);
  try {
    const fresh=await api();
    if(!fresh.db)throw Error("Unable to load this business. Refresh and try again.");
    const snapshot=checkedBackup({format:"BN-1",businessId,savedAt:new Date().toISOString(),...fresh.db});
    await loadLib("excel");
    const buffer=await backupWorkbook(snapshot);
    const name=snapshot.settings.name.replace(/[\\/:*?"<>|]/g,"-").slice(0,65);
    download(buffer,name+"-"+businessId.slice(0,8)+"-stock-and-bills-backup-"+today()+".xlsx",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    toast(backupCounts(snapshot).slice(0,3).map(([k,n])=>n+" "+k.toLowerCase()).join(" · "));
  } finally {controls.forEach(b=>b.disabled=false);}
}
function restore() {
  let selected=null;
  modal("Restore backup",
    `<p>Choose a backup for <strong>${esc(db.settings.name)}</strong>. Restoring replaces this business’s records and settings. Other businesses and your login stay unchanged.</p>
    ${button("Back up current data","backup","Download","outline")}
    <input type="file" name="file" accept=".xlsx,.json" required class="form-control my-3">
    <div id="restorePreview" role="status"></div>
    <label class="check"><input type="checkbox" name="replace" disabled required> Replace this business’s records with the saved version</label>`,
    async (f,form)=>{
      if(!selected || !form.elements.replace.checked || selected.file!==form.elements.file.files[0]) throw Error("Check the file and confirm replacement.");
      await save({action:"restore",data:selected.data},"Business restored","dashboard");
    },"Restore data");
  const form=$("#modform"), field=form.elements.file, check=form.elements.replace,
    submit=form.querySelector("[type=submit]"), preview=$("#restorePreview");
  submit.disabled=true;
  check.onchange=()=>{submit.disabled=!selected||!check.checked;};
  field.onchange=async()=>{
    const file=field.files[0];
    selected=null;
    check.checked=false;
    check.disabled=submit.disabled=true;
    $("#form-error").hidden=true;
    preview.textContent=file?"Checking backup…":"";
    if(!file)return;
    try {
      const data=await readBusinessBackup(file);
      if(field.files[0]!==file)return;
      selected={file,data};
      const current=backupCounts(raw);
      preview.innerHTML=`<strong>${esc(data.settings.name)}</strong>
        <table class="table"><thead><tr><th>Records</th><th>Current</th><th>Backup</th></tr></thead><tbody>
        ${backupCounts(data).map(([k,n],i)=>`<tr><td>${k}</td><td>${current[i][1]}</td><td>${n}</td></tr>`).join("")}</tbody></table>`;
      check.disabled=false;
    } catch(e) {
      if(field.files[0]===file)preview.textContent="Cannot restore. "+e.message;
    }
  };
}
const templateHeaders = [
  "Name",
  "Code",
  "Stock",
  "Unit",
  "Selling Price",
  "Purchase Price",
  "GST",
  "Free",
];
async function workbook(rows, name) {
  await loadLib("excel");
  let wb = new ExcelJS.Workbook(),
    sheet = wb.addWorksheet("Records");
  sheet.addRows(rows);
  sheet.columns.forEach((col, i) => {
    col.width = Math.min(
      60,
      Math.max(16, ...rows.slice(0, 1000).map((r) => String(r[i] ?? "").length + 3)),
    );
  });
  sheet.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF5438BD" } };
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  download(
    await wb.xlsx.writeBuffer(),
    name + ".xlsx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
}
async function templateFile() {
  await workbook([templateHeaders], "Billnest-item-template");
}
async function exportTable() {
  const cols = tableSpec.columns.filter((c) => c[1]);
  let rows = filtered().map((r) =>
    cols.map(([title, k, cell]) => {
      if (!cell) return typeof k === "function" ? k(r) : (r[k] ?? "");
      if (
        [
          "Selling price",
          "Purchase price",
          "Balance",
          "Opening",
          "Movement",
          "Stock",
          "GST",
          "Amount",
          "Total",
          "Bill value",
          "Payment effect",
          "Taxable",
          "CGST",
          "SGST",
          "Money in",
          "Money out",
        ].includes(title)
      ) {
        const v = typeof k === "function" ? k(r) : r[k];
        if (v == null) return "";
        if (title === "Money in" || title === "Money out") return Math.max(0, v) / 100;
        if (typeof v === "number")
          return v / (["Opening", "Movement", "Stock"].includes(title) ? 1000 : 100);
      }
      let el = document.createElement("div");
      el.innerHTML = cell(r);
      return el.innerText || el.textContent;
    }),
  );
  if (page === "items") {
    const records = filtered().map((i) => [
      i.name,
      i.code,
      i.stock === null ? "" : i.stock / 1000,
      i.unit,
      i.sell === null ? "" : i.sell / 100,
      i.buy === null ? "" : i.buy / 100,
      i.gst / 100,
      i.free ? "Yes" : "No",
    ]);
    return workbook([templateHeaders, ...records], "Billnest-items-" + today());
  }
  await workbook([cols.map((c) => c[0]), ...rows], "Billnest-" + page + "-" + today());
}
function importItems() {
  modal(
    "Import items from Excel",
    `<p>Use the first sheet of an .xlsx file. Each row adds a new item. Name, unique code and unit are required.</p>
 ${button("Download template", "template", "Download", "outline")}
 <div class="hint my-3">Use ${units.join(", ")}. Enter GST as a number such as 5. Leave unknown prices or stock blank. Use Yes for a free item.</div>
 <input class="form-control" name="file" type="file" accept=".xlsx" required>`,
    async (f) => {
      if (f.file.size > 3000000) throw Error("Use an .xlsx workbook smaller than 3 MB.");
      await loadLib("excel");
      let wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await f.file.arrayBuffer());
      let sheet = wb.worksheets[0];
      if (!sheet) throw Error("No sheet found.");
      const headers = sheet.getRow(1).values.map((x) => String(x).trim().toLowerCase());
      if (!["name", "code", "unit"].every((n) => headers.includes(n)))
        throw Error("Missing headers. Use the template.");
      let data = [];
      sheet.eachRow((row, n) => {
        if (n === 1) return;
        const field = (name) => {
          let i = headers.indexOf(name);
          return i < 1 ? "" : row.getCell(i).text.trim();
        };
        const value = (name, s = 100) => {
          let v = field(name);
          if (!v) return null;
          if (!Number.isFinite(Number(v))) throw Error("Check " + name + " on row " + n + ".");
          return toInt(v, s);
        };
        let free = field("free").toLowerCase();
        if (!["", "yes", "no", "true", "false", "1", "0"].includes(free))
          throw Error("Check Free on row " + n + ".");
        data.push({
          name: field("name"),
          code: field("code"),
          unit: field("unit").toUpperCase(),
          opening: value("stock", 1000),
          sell: value("selling price"),
          buy: value("purchase price"),
          gst: value("gst") ?? 500,
          free: ["yes", "true", "1"].includes(free),
        });
      });
      await save({ action: "import", data }, count(data.length, "item") + " added", "items");
    },
    "Import items",
  );
}
