// Server and browser share one calculation engine. Money = paise, quantity = thousandths, GST = basis points.
globalThis.Ledger = (() => {
  const ref = (b) =>
  (({ sale: "INV", purchase: "PUR", saleReturn: "SR", purchaseReturn: "PR" })[b.kind] || "") +
  "-" +
  String(b.number).padStart(4, "0");
  const kinds = ["sale", "purchase", "saleReturn", "purchaseReturn"];
  const units = ["PCS", "PAIR", "HF", "KGS", "JAR", "PKT", "SET", "BAG", "BOX", "CTN", "LTR"];
  const tables = ["parties", "items", "bills", "entries", "receipts"];
  const sign = (k) => (["sale", "purchaseReturn"].includes(k) ? 1 : -1);
  const key = (rows, id) => rows.find((x) => x.id === id);
  const sum = (rows, fn) => rows.reduce((a, b) => a + fn(b), 0);
  function check(ok, msg = "Invalid data. Check the form and try again.") {
    if (!ok) throw Error(msg);
  }
  function str(v, label, limit = 120, optional = false) {
    check(
      typeof v === "string" &&
        (optional || v.trim()) &&
        v.trim().length <= limit &&
        !/[\x00-\x1f]/.test(v),
      "Check " + label + " (maximum " + limit + " characters).",
    );
    return v.trim();
  }
  function choice(v, list, label) {
    check(list.includes(v), "Choose a valid " + label + ".");
    return v;
  }
  function num(v, label, min = 0, max = 99999999999) {
    check(Number.isSafeInteger(v) && v >= min && v <= max, "Check " + label + ".");
    return v;
  }
  function date(v) {
    check(
      typeof v === "string" &&
        /^\d{4}-\d\d-\d\d$/.test(v) &&
        !isNaN(Date.parse(v)) &&
        new Date(v).toISOString().slice(0, 10) === v,
      "Enter a valid date.",
    );
    return v;
  }
  function phone(v, optional = false) {
    check(
      (optional && v === "") || (typeof v === "string" && /^\d{10}$/.test(v)),
      "Enter a 10-digit mobile number.",
    );
    return v;
  }
  function validatedLogo(value) {
    check(typeof value==="string" && value.length<=80000 &&
      (!value || /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(value)), "Invalid logo.");
    return value;
  }
  function settings(o, blank = false) {
    let s = {
      name: str(o.name, "company name", 10000),
      ...(o.signature ? {signature:validatedLogo(o.signature)} : {}),
      ...(o.logo!==undefined ? {logo:validatedLogo(o.logo)} : {}),
      address: str(o.address, "address", 180, blank),
      city: str(o.city, "jurisdiction", 50, blank),
      mobile: phone(o.mobile, blank),
      gstin: str(o.gstin, "GSTIN", 15, blank).toUpperCase(),
      threshold: num(o.threshold, "low stock threshold"),
      cash: num(o.cash, "opening cash", -99999999999),
      bank: num(o.bank, "opening bank", -99999999999),
    };
    check((blank && !s.gstin) || /^[0-9A-Z]{15}$/.test(s.gstin), "Enter a 15-character GSTIN.");
    for (let k of kinds) s[k] = num(o[k], "next number", 1, 999999999);
    return s;
  }
  function party(o) {
    const gstin = str(o.gstin ?? "", "GSTIN", 15, true).toUpperCase(),
      pan = str(o.pan ?? "", "PAN", 10, true).toUpperCase(),
      email = str(o.email ?? "", "email", 150, true);
    check(!gstin || /^[A-Z0-9]{15}$/.test(gstin), "Enter a 15-character GSTIN.");
    check(!pan || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan), "Check the PAN number.");
    check(!email || /^[^\s@]+@[^\s@]+$/.test(email), "Check the email address.");
    return {
      name: str(o.name, "party name"),
      ...(gstin ? { gstin } : {}),
      ...(pan ? { pan } : {}),
      ...(email ? { email } : {}),
      category: str(o.category, "category", 50, true),
      mobile: phone(o.mobile, true),
      type: choice(o.type, ["Customer", "Supplier", "Both"], "party type"),
      opening: num(o.opening, "opening balance", -99999999999),
    };
  }
  function item(o) {
    const hsn=str(o.hsn??"","HSN",8,true);
    check(!hsn || /^\d{4,8}$/.test(hsn),"Check the HSN code.");
    check(typeof o.free === "boolean");
    if (/\bFREE\b/i.test(o.name)) o = { ...o, free: true };
    return {
      ...(o.type === "Service" ? { type: "Service" } : {}),
      ...(o.category?.trim() ? { category: str(o.category, "item category", 50) } : {}),
      ...(!o.free && o.exTax != null
        ? { exTax: num(o.exTax, "price before tax", 0, 999999999) }
        : {}),
      name: str(o.name, "item name"),
      code: str(o.code, "item code", 32),
      ...(hsn?{hsn}:{}),
      unit: choice(o.unit, units, "unit"),
      opening:
        o.type === "Service" || o.opening === null ? null : num(o.opening, "stock", -99999999999),
      free: o.free,
      sell: o.free
        ? 0
        : o.sell === null
          ? null
          : num(
              o.exTax != null ? Math.round((o.exTax * (10000 + o.gst)) / 10000) : o.sell,
              "selling price",
              0,
              999999999,
            ),
      buy: o.buy === null ? null : num(o.buy, "purchase price", 0, 999999999),
      gst: o.free ? 0 : num(o.gst, "GST percentage", 0, 10000),
    };
  }
  function calc(l) {
    if (
      !Number.isSafeInteger(l.qty) ||
      !Number.isSafeInteger(l.price) ||
      !Number.isSafeInteger(l.gst) ||
      l.qty <= 0
    )
      return { amount: 0, base: 0, tax: 0, rate: 0 };
    let amount = Math.floor((l.qty * l.price + 500) / 1000);
    let base = Math.floor((amount * 10000 + Math.floor((10000 + l.gst) / 2)) / (10000 + l.gst));
    return {
      amount,
      base,
      tax: amount - base,
      rate: l.qty
        ? Number(
            (BigInt(amount) * 20000000n + BigInt((10000 + l.gst) * l.qty)) /
              (2n * BigInt((10000 + l.gst) * l.qty)),
          )
        : 0,
    };
  }
  function totals(lines) {
    let amount = 0,
      tax = 0,
      qty = 0,
      groups = {};
    for (const l of lines) {
      let a = calc(l);
      amount += a.amount;
      tax += a.tax;
      qty += l.qty;
      if (l.gst) groups[l.gst] = (groups[l.gst] || 0) + a.tax;
    }
    let cgst = 0;
    const split = Object.entries(groups).map(([gst, value]) => {
      const c = Math.round(value / 2);
      cgst += c;
      return { rate: Number(gst) / 200, cgst: c, sgst: value - c };
    });
    return { amount, base: amount - tax, tax, qty, cgst, sgst: tax - cgst, split };
  }
  function bill(db, o, old, restore) {
    let kind = choice(o.kind, kinds, "bill type"),
      p = key(db.parties, o.party);
    check(restore || old || !kind.startsWith("purchase"), "Use Add Stock to receive items.");
    check(p, "Select a party.");
    check(!old || kind === old.kind, "Bill type cannot change.");
    const number =
      restore || o.number !== undefined
        ? num(o.number, "bill number", 1, 999999999)
        : (old?.number ?? db.settings[kind]);
    check(
      !db.bills.some((b) => b.kind === kind && b.id !== old?.id && b.number === number),
      "That bill number is already in use. Enter another number.",
    );
    check(Array.isArray(o.lines) && o.lines.length, "Add at least one item.");
    const lines = o.lines.map((l, idx) => {
      let i = key(db.items, l.item);
      check(i, "Choose an item on line " + (idx + 1) + ".");
      if (!restore && kind.startsWith("sale"))
        check(l.qty % 1000 === 0, "Enter a whole number for quantity.");
      const historic = old?.lines.find(
        (a) =>
          a.item === i.id &&
          a.name === l.name &&
          a.gst === l.gst &&
          a.unit === l.unit &&
          a.free === l.free,
      );
      let original = restore
        ? {
            name: str(l.name, "item name"),
            unit: choice(l.unit, units, "unit"),
            gst: num(l.gst, "GST", 0, 10000),
            free: l.free === true,
          }
        : historic || i;
      return {
        item: i.id,
        name: original.name,
        unit: original.unit,
        qty: num(l.qty, "quantity", 1, 9000000),
        price: original.free ? 0 : num(l.price, "price", 0, 999999999),
        gst: original.free ? 0 : original.gst,
        free: original.free,
      };
    });
    let t = totals(lines);
    num(t.amount, "total amount", 0, 89999999999);
    // Preserve the accounting treatment of historical documents on edit and restore.
    const recordOnly =
      kind === "saleReturn" && (restore ? o.recordOnly === true : !old || old.recordOnly === true);
    const paid = recordOnly ? 0 : num(o.paid, "amount paid", 0, t.amount);
    let d = date(o.date),
      due = recordOnly ? d : date(o.due);
    check(due >= d, "Due date cannot be before bill date.");
    check(
      restore || old || db.settings.gstin,
      "Complete this business’s details in Settings before billing.",
    );
    const {logo, signature, ...seller} = restore ? settings(o.seller) : old?.seller || db.settings;
    return {
      kind,
      number,
      party: p.id,
      customer: restore ? str(o.customer, "party") : old?.party === p.id ? old.customer : p.name,
      ship: str(o.ship, "shipping name"),
      date: d,
      due,
      lines,
      paid,
      account: recordOnly ? null : choice(o.account, ["cash", "bank"], "account"),
      ...(recordOnly ? { recordOnly: true } : {}),
      seller,
    };
  }
  function entry(db, o) {
    let kind = choice(o.kind, ["in", "out", "expense", "receive", "pay"], "entry type");
    let pay = ["receive", "pay"].includes(kind);
    if (pay) check(key(db.parties, o.party), "Select a party.");
    return {
      kind,
      account: choice(o.account, ["cash", "bank"], "account"),
      date: date(o.date),
      amount: num(o.amount, "amount", 1),
      party: pay ? o.party : null,
      bill: pay && o.bill ? num(o.bill, "bill", 1) : null,
      note: str(o.note, "description", 180, pay),
    };
  }
  function verify(db) {
    const codes = new Set();
    for (const i of db.items) {
      const code = i.code.toUpperCase();
      check(!codes.has(code), "Duplicate item code " + i.code + ".");
      codes.add(code);
    }
    for (const k of kinds) {
      check(
        !db.bills.some((b) => b.kind === k && b.number === db.settings[k]),
        "Choose an unused next number in Settings.",
      );
    }
    const remaining = {};
    for (const b of db.bills) remaining[b.id] = totals(b.lines).amount - b.paid;
    for (const e of db.entries)
      if (e.bill) {
        const b = key(db.bills, e.bill);
        check(
          b && b.party === e.party && b.kind === (e.kind === "receive" ? "sale" : "purchase"),
          "Remove or reassign the linked payment first.",
        );
        check(e.date >= b.date, "A linked payment cannot predate its bill.");
        remaining[b.id] -= e.amount;
        check(remaining[b.id] >= 0, "Payment exceeds the balance of this bill.");
      }
  }
  function stockUnits(value, unit) {
    const scaled=Math.round(value*1000);
    check(Number.isFinite(value) && value>0 && value<=999999 && scaled/1000===value,
      "Enter a positive quantity up to 999999 with at most three decimals.");
    check(["BAG","KGS","LTR"].includes(unit)||Number.isInteger(value),
      "Enter a whole quantity for "+unit+".");
    return value;
  }
  function scannedStock(before,data) {
    check(Array.isArray(data?.lines) && data.lines.length>0 && data.lines.length<=100,
      "Review between 1 and 100 products.");
    const db=structuredClone(before), stock=view(db).items;
    const norm=s=>s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g," ");
    const seen=new Set(), created=[], duplicates=[];
    const when=date(data.date), note=str(data.note||"","reference",120,true);
    let serial=db.items.length+1;
    for(const [idx,line] of data.lines.entries()){
      try{
        let itemId=line.item;
        if(itemId===null){
          const name=str(line.name,"product name");
          check(!db.items.some(i=>norm(i.name)===norm(name)), "Select the existing product or combine repeated rows.");
          let code=str(line.code||"","item code",32,true);
          if(!code){
            do {code="ITM"+String(serial++).padStart(3,"0")}
            while(db.items.some(i=>i.code.toUpperCase()===code));
          }
          check(!db.items.some(i=>norm(i.code)===norm(code)),"Choose an unused item code.");
          itemId=insert(db,"items",{name,code,unit:line.unit,hsn:line.hsn,buy:line.buy,sell:line.sell,
            gst:line.gst,free:false,opening:0});
          created.push(itemId);
        }else{
          const product=key(stock,num(itemId,"product",1));
          check(product && product.type!=="Service","Choose a stock product.");
          check(product.unit===line.unit,"Check the receiving unit.");
          if(product.stock===null){
            const current=num(line.current,"stock before delivery",-99999999999,99999999999);
            key(db.items,itemId).opening=num(current-product.moved,"opening stock",-99999999999,99999999999);
          }
          if(db.receipts.some(r=>r.item===itemId && r.date===when &&
             (r.units===line.units || (note && norm(r.note||"")===norm(note))))) duplicates.push(product.name);
        }
        check(!seen.has(itemId),"Combine repeated rows for the same product.");
        seen.add(itemId);
        insert(db,"receipts",{item:itemId,units:line.units,date:when,note});
      }catch(e){throw Error("Row "+(idx+1)+". "+e.message)}
    }
    check(!duplicates.length || data.allowRepeat===true,"Possible duplicate delivery. Review stock additions first.");
    verify(db);
    return {db,result:{count:seen.size,created:created.length,duplicates}};
  }
  function receipt(db, o, restore) {
    const product = key(db.items, o.item);
    check(product, "Choose an item.");
    check(product.type !== "Service", "Services do not carry stock.");
    check(restore || product.opening !== null, "Enter the current stock in Items first.");
    return {
      item: product.id,
      units: stockUnits(o.units,product.unit),
      date: date(o.date),
      note: str(o.note || "", "note", 120, true),
    };
  }
  function insert(db, table, o, id, restore = false) {
    let rows = db[table],
      old = id && !restore ? key(rows, id) : null;
    if (id && !restore) check(old, "Record no longer exists.");
    if (table === "items" && old && o.type === "Service" && old.type !== "Service")
      check(!old.opening, "Set opening stock to zero before changing to a service.");
    if (
      table === "items" &&
      old &&
      (old.unit !== o.unit || (old.type === "Service") !== (o.type === "Service"))
    )
      check(
        !db.receipts.some((r) => r.item === id) &&
          !db.bills.some((b) => b.lines.some((l) => l.item === id)),
        "The unit and type are in use on a bill or stock addition. Add a new item instead.",
      );
    let value =
      table === "receipts"
        ? receipt(db, o, restore)
        : table === "items"
          ? item(o)
          : table === "parties"
            ? party(o)
            : table === "entries"
              ? entry(db, o)
              : bill(db, o, old, restore);
    let nextId = id || rows.reduce((max, x) => Math.max(max, x.id), 0) + 1;
    if (old) rows[rows.indexOf(old)] = { id: nextId, ...value };
    else rows.push({ id: nextId, ...value });
    if (table === "bills" && !restore && value.number !== old?.number) {
      const k = value.kind;
      if (value.number >= db.settings[k]) {
        const used = new Set(db.bills.filter((b) => b.kind === k).map((b) => b.number));
        let next = value.number;
        do {
          next = next === 999999999 ? 1 : next + 1;
        } while (used.has(next));
        db.settings[k] = next;
      }
    }
    return nextId;
  }
  function change(db, cmd) {
    const { action, table, data, id } = cmd;
    let result = null;
    if (action === "scannedStock") return scannedStock(db,data);
    if (action === "scannedSale") {
      check(data?.kind === "sale" && !id && Array.isArray(data.lines), "Invalid scanned invoice.");
      // Work on a copy so a rejected bill cannot create orphan master records.
      db = structuredClone(db);
      const norm = name => name.trim().replace(/\s+/g," ").toLowerCase();
      const sale = {...data};
      if (sale.party === -1) {
        const name = str(cmd.newParty, "customer name");
        check(!db.parties.some(p=>norm(p.name)===norm(name)), "Select the existing customer.");
        sale.party = insert(db,"parties",{name,category:"",type:"Customer",mobile:"",opening:0});
      }
      const added = new Map();
      let serial = db.items.length + 1;
      sale.lines = data.lines.map(line=>{
        if (!(line.item < 0)) return line;
        const name = str(line.name, "item name");
        const ident = norm(name);
        let itemId = added.get(ident);
        if (!itemId) {
          check(!db.items.some(i=>norm(i.name)===ident), "Select the existing item " + name + ".");
          let code;
          do { code = "ITM" + String(serial++).padStart(3,"0"); }
          while (db.items.some(i=>i.code.toUpperCase()===code));
          itemId = insert(db,"items",{name,code,unit:line.unit,opening:null,free:false,buy:null,sell:line.price,gst:line.gst});
          added.set(ident,itemId);
        }
        const product=key(db.items,itemId);
        check(product.unit===line.unit && product.gst===line.gst && (!product.free||line.price===0),
          "Check unit, free status and tax for " + name + ".");
        return {...line,item:itemId};
      });
      result=insert(db,"bills",sale);
    } else if (action === "syncBusiness") {
      check(cmd.items === true || cmd.parties === true, "Choose Items or Parties.");
      const source = view(cmd.sourceData);
      result = { items: 0, parties: 0, skipped: 0 };
      for (const t of ["items","parties"]) {
        if (cmd[t] !== true) continue;
        const product = t === "items";
        const identity = x => JSON.stringify(product ? [x.code, x.name, x.unit] :
          [x.name, x.gstin || "", x.mobile || "", x.type || "Customer"]).toLowerCase();
        const existing = new Map();
        for (const row of db[t]) {
          const k = identity(row);
          existing.set(k, (existing.get(k) || 0) + 1);
        }
        for (const x of source[t]) {
          const k = identity(x);
          if (existing.get(k)) {
            existing.set(k,existing.get(k)-1);
            result.skipped++;
            continue;
          }
          const opening = product ? (cmd.stock ? x.stock : 0) : (cmd.balances ? x.balance : 0);
          insert(db,t,{...x,opening});
          result[t]++;
        }
      }
    } else if (action === "restore") {
      check(data?.format === "BN-1", "Select a Billnest backup file.");
      db = {
        settings: settings(data.settings, true),
        parties: [],
        items: [],
        bills: [],
        entries: [],
        receipts: [],
      };
      for (const t of tables) {
        if (t === "receipts" && data[t] === undefined) continue;
        check(Array.isArray(data[t]), "Incomplete backup.");
        let ids = new Set();
        for (const x of data[t]) {
          check(!ids.has(x.id), "Duplicate record in backup.");
          ids.add(x.id);
          insert(db, t, x, num(x.id, "record ID", 1), true);
        }
      }
    } else if (action === "logo") db.settings.logo=validatedLogo(data);
    else if (action === "signature") {
      if(data==="") delete db.settings.signature;
      else db.settings.signature=validatedLogo(data);
    }
    else if (action === "settings") db.settings = settings({logo:db.settings.logo,...data,signature:db.settings.signature});
    else if (action === "import") {
      check(
        Array.isArray(data) && data.length && data.length <= 3000,
        "Import 1 to 3,000 items at a time.",
      );
      data.forEach((o, i) => {
        try {
          insert(db, "items", o);
        } catch (e) {
          throw Error("Row " + (i + 2) + ". " + e.message);
        }
      });
    } else {
      choice(table, tables, "record type");
      if (id != null) num(id, "record ID", 1);
      if (action === "delete") {
        const record = key(db[table], id);
        check(record, "Record not found.");
        if (table === "bills")
          check(cmd.billConfirmation === ref(record), "Enter the full bill number exactly as shown.");
        if (table === "parties")
          check(
            ![...db.bills, ...db.entries].some((r) => r.party === id),
            "Party is in use on a bill or payment.",
          );
        if (table === "items")
          check(
            !db.receipts.some((r) => r.item === id) &&
              !db.bills.some((b) => b.lines.some((l) => l.item === id)),
            "Item is in use on a bill or stock addition.",
          );
        if (table === "bills") for (const e of db.entries) if (e.bill === id) e.bill = null;
        db[table] = db[table].filter((x) => x.id !== id);
      } else {
        check(action === "save");
        result = insert(db, table, data, id);
      }
    }
    verify(db);
    return { db, result };
  }
  // Derive balances from the immutable opening values and current transactions. No compensating writes.
  function view(db) {
    const parties = db.parties.map((p) => ({ ...p, balance: p.opening }));
    const items = db.items.map((i) => ({ ...i, stock: i.opening, moved: 0 }));
    const receipts = db.receipts || [];
    for (const r of receipts) {
      const i = key(items, r.item);
      i.moved += Math.round(r.units * 1000);
      if (i.stock !== null) i.stock += Math.round(r.units * 1000);
    }
    const accounts = { cash: db.settings.cash, bank: db.settings.bank };
    const moves = [];
    const bills = db.bills.map((b) => {
      const t = totals(b.lines),
        s = sign(b.kind);
      if (b.recordOnly) return { ...b, ...t, balance: 0 };
      for (const l of b.lines) {
        const i = key(items, l.item);
        if (i.type === "Service") continue;
        i.moved -= s * l.qty;
        if (i.stock !== null) i.stock -= s * l.qty;
      }
      key(parties, b.party).balance += s * (t.amount - b.paid);
      accounts[b.account] += s * b.paid;
      if (b.paid)
        moves.push({
          source: "bills",
          id: b.id,
          account: b.account,
          date: b.date,
          delta: s * b.paid,
          name: b.customer,
          kind: b.kind,
          number: b.number,
        });
      return { ...b, ...t, balance: t.amount - b.paid };
    });
    for (const e of db.entries) {
      const delta = (["receive", "in"].includes(e.kind) ? 1 : -1) * e.amount;
      if (e.party) key(parties, e.party).balance -= delta;
      if (e.bill) key(bills, e.bill).balance -= e.amount;
      accounts[e.account] += delta;
      moves.push({
        ...e,
        delta,
        source: "entries",
        name: e.party ? key(parties, e.party).name : e.note,
      });
    }
    return {
      parties,
      items,
      accounts,
      bills,
      moves,
      receipts,
      entries: db.entries,
      settings: db.settings,
    };
  }
  return { stockUnits, validatedLogo, ref, kinds, units, tables, sign, key, sum, calc, totals, change, view };
})();
