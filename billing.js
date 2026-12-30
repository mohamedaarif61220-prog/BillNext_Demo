"use strict";
const billList = (rows, opts = {}) =>
  grid(
    rows,
    [
      ["Bill no.", ref, (b) => link(ref(b), "go:preview/" + b.id)],
      ["Date", "date", (b) => dateText(b.date)],
      ["Party", "customer"],
      ["Type", (b) => names[b.kind]],
      ["Total", "amount", (b) => money(b.amount), "end"],
      ["Balance", "balance", (b) => (b.recordOnly ? "—" : money(b.balance)), "end"],
      [
        "Status",
        (b) =>
          b.recordOnly
            ? "Recorded"
            : !b.balance
              ? "Paid"
              : b.due < today()
                ? "Overdue"
                : b.balance < b.amount
                  ? "Partial"
                  : "Unpaid",
        (b) =>
          b.recordOnly
            ? badge("Recorded", "green")
            : !b.balance
              ? badge("Paid", "green")
              : b.due < today()
                ? badge("Overdue", "red")
                : badge(b.balance < b.amount ? "Partial" : "Unpaid", "orange"),
      ],
      [
        "Actions",
        null,
        (b) =>
          actions(
            "bills",
            b,
            "go:bill/" + b.kind + "/" + b.id,
            ib("Eye", "go:preview/" + b.id, "View bill"),
          ),
        "end",
      ],
    ],
    {
      placeholder: "Search bills",
      action: (b) => "go:preview/" + b.id,
      none: "No bills in this view",
      ...opts,
    },
  );
function recentPage() {
  let all = db.bills.slice().sort(byDate);
  return (
    head("Recent bills") +
    billList(parts[1] === "overdue" ? all.filter((b) => b.balance && b.due < today()) : all, {
      filter: filterBy(
        [
          ["all", "All bills"],
          ["overdue", "Overdue"],
        ],
        "recent/",
        parts[1],
      ),
    })
  );
}
const tabs = (base, list, k) =>
  `<div class="tabrow">${list.map(([val, name]) => `<a href="#${base}/${val}" class="${k === val ? "chosen" : ""}">${name}</a>`).join("")}</div>`;
function trades() {
  let sale = page === "sales",
    kind = sale ? "sale" : "purchase",
    pay = sale ? "receive" : "pay",
    tab = parts[1] || "bills";
  let bills = db.bills.filter((b) => b.kind === kind).sort(byDate),
    returns = db.bills.filter((b) => b.kind === kind + "Return").sort(byDate),
    paid = db.entries.filter((e) => e.kind === pay);
  let filter = filterBy(
    [
      ["all", "All dates"],
      ["today", "Today"],
      ["month", "This month"],
    ],
    page + "/bills/",
    parts[2],
  );
  let selected = bills.filter((b) =>
    parts[2] === "today"
      ? b.date === today()
      : parts[2] === "month"
        ? b.date.slice(0, 7) === today().slice(0, 7)
        : true,
  );
  let action =
    tab === "payments"
      ? button("Record payment", "entry:" + pay, "Plus")
      : tab === "returns"
        ? button("Create return", "go:bill/" + kind + "Return", "Plus")
        : button(sale ? "Create sales invoice" : "Create purchase bill", "go:bill/" + kind, "Plus");
  let payments = [
    ...paid.map((e) => ({ ...e, source: "entries" })),
    ...bills
      .filter((b) => b.paid > 0)
      .map((b) => ({ ...b, amount: b.paid, bill: b.id, source: "bills" })),
  ].sort(byDate);
  return (
    head(sale ? "Sales" : "Purchases", action) +
    cards(
      metric(
        sale ? "Total sales" : "Total purchases",
        money(sum(bills, (b) => b.amount)),
        "ReceiptText",
        "purple",
        count(bills.length, "bill"),
      ),
      metric(
        sale ? "Payments received" : "Payments made",
        money(sum(payments, (p) => p.amount)),
        "Wallet",
        "green",
        count(payments.length, "payment"),
      ),
      metric(
        "Returns",
        money(sum(returns, (b) => b.amount)),
        "Undo2",
        "orange",
        count(returns.length, "return"),
      ),
    ) +
    tabs(
      page,
      [
        ["bills", sale ? "Invoices" : "Bills"],
        ["payments", "Payments"],
        ["returns", "Returns"],
      ],
      tab,
    ) +
    (tab === "payments"
      ? grid(
          payments,
          [
            ["Date", "date", (e) => dateText(e.date)],
            ["Party", (e) => partyName(e.party)],
            ["Bill", (e) => (e.bill ? ref(key(db.bills, e.bill)) : "On account")],
            ["Account", "account"],
            ["Amount", "amount", (e) => money(e.amount), "end"],
            [
              "Actions",
              null,
              (e) =>
                e.source === "entries"
                  ? actions("entries", e, "editentry:" + e.id)
                  : link("View bill", "go:preview/" + e.id),
              "end",
            ],
          ],
          { placeholder: "Search payments" },
        )
      : billList(tab === "returns" ? returns : selected, {
          filter: tab === "returns" ? "" : filter,
        }))
  );
}
function entryForm(kind, billId, id, partyId) {
  let old = key(db.entries, id),
    b = key(db.bills, billId);
  kind = old?.kind || kind;
  let pay = ["receive", "pay"].includes(kind),
    e = old || {
      party: b?.party || partyId,
      bill: b?.id,
      date: today(),
      amount: b?.balance,
      account: "cash",
    };
  modal(
    (old ? "Edit " : "Record ") + names[kind].toLowerCase(),
    `<div class="fields">
    ${pay ? select("Party", "party", partyOpts(), e.party, "required", true) + select("Apply to bill", "bill", [], "", "", true) : ""}
    ${number("Amount (₹)", "amount", e.amount, 'min="0.01" required')}
    ${select("Account", "account", accountOptions, e.account)}
    ${input("Date", "date", e.date, "date", "required", true)}
    ${input(pay ? "Note (optional)" : kind === "expense" ? "Expense description" : "Description", "note", e.note, "text", pay ? 'maxlength="180"' : 'required maxlength="180"', true)}
   </div>`,
    (f) =>
      save(
        {
          action: "save",
          table: "entries",
          id: id || null,
          data: {
            ...f,
            kind,
            amount: toInt(f.amount),
            party: Number(f.party) || null,
            bill: Number(f.bill) || null,
          },
        },
        "Transaction saved",
      ),
    "Save transaction",
  );
  if (pay) {
    let form = $("#modform"),
      ps = form.elements.party,
      bs = form.elements.bill;
    function update() {
      let list = db.bills.filter(
        (r) =>
          r.party === +ps.value &&
          r.kind === (kind === "receive" ? "sale" : "purchase") &&
          (r.balance > 0 || r.id === old?.bill),
      );
      bs.innerHTML = options(
        [
          ["", "On account · party balance only"],
          ...list.map((r) => [
            r.id,
            ref(r) + " · " + money(r.balance + (old?.bill === r.id ? old.amount : 0)) + " due",
          ]),
        ],
        e.bill,
      );
    }
    ps.onchange = update;
    update();
    bs.onchange = () => {
      let r = key(db.bills, +bs.value);
      if (r) form.elements.amount.value = (r.balance + (old?.bill === r.id ? old.amount : 0)) / 100;
    };
  }
}
let draft;
function billEditor() {
  let kind = parts[1],
    old = key(db.bills, +parts[2]);
  if (!Ledger.kinds.includes(kind) || (parts[2] && !old)) return empty("Bill not found");
  draft = {
    kind,
    id: old?.id,
    old,
    party: old?.party,
    lines: structuredClone(old?.lines || []),
    current: null,
    selected: -1,
    purchase: kind.startsWith("purchase"),
    ret: kind.endsWith("Return"),
    recordOnly: kind === "saleReturn" && (!old || old.recordOnly === true),
  };
  let n = ref(old || { kind, number: db.settings[kind] });
  let name = names[kind],
    title = (old ? "Edit " : "Create ") + name.toLowerCase();
  return (
    head(
      title,
      (kind==="sale"&&!old?button("Scan bill","scanbill","ScanLine","outline"):"") + button(
        "Cancel",
        "go:" + (old ? "preview/" + old.id : draft.purchase ? "purchases" : "sales"),
        "X",
        "outline",
      ),
    ) +
    `
  <form id="billform"><div class="panel editor"><div class="billgrid">
   <div class="field picker"><span>${draft.purchase ? "Supplier" : "Bill to"}</span><div class="inputicon">${icon("Search")}<input class="form-control" id="partysearch" aria-label="Bill to or supplier" required autocomplete="off" placeholder="Search parties" value="${esc(partyName(draft.party))}"></div><div id="partylist" class="suggest" hidden></div></div>
   ${input("Ship to", "ship", old?.ship, "text", 'required maxlength="120" placeholder="Same as party"')}
   ${input("Bill number", "billno", n, "text", 'required autocomplete="off" inputmode="numeric" maxlength="13" spellcheck="false"')}
   ${input("Bill date", "date", old?.date || today(), "date", "required")}
   ${draft.recordOnly ? "" : input("Due date", "due", old?.due || later(today()), "date", "required")}
  </div></div>
  <section class="panel editor"><div class="invoiceItemHead"><h2>Items</h2>
   ${button("Create New Item", "newitem", "PackagePlus", "outline")}</div>
   <div class="addline"><div class="field picker"><span>Item</span><div class="inputicon">${icon("Search")}<input class="form-control" id="itemsearch" aria-label="Find an item" placeholder="Search by name or code" autocomplete="off"></div><div id="itemlist" class="suggest" hidden></div></div>
   ${input("Quantity", "lineqty", 1, "number", 'min="1" max="9000" step="1" inputmode="numeric"')}
   ${number("Price incl. GST (₹)", "lineprice", null, 'min="0"')}
   ${button("Add item", "addline", "Plus", "light")}</div><div class="hint" id="linehint">Select an item and press Enter after the quantity to add it.</div>
   <div class="tablebox"><table class="lines"><thead><tr><th>Item</th><th>Qty</th><th>Price (₹)</th><th>GST</th><th class="end">Tax</th><th class="end">Amount</th><th></th></tr></thead><tbody id="linesbody"></tbody></table></div>
   <div id="emptylines">${empty("Add the first item to this bill", "", "PackagePlus")}</div></section>
  <section class="panel editor checkout"><div>${
    draft.recordOnly
      ? "<h2>Return record</h2><p>Saving this return leaves stock, the customer’s balance, cash and bank balances unchanged.</p>"
      : `<h2>Payment</h2><div class="fields">
   ${number(draft.ret ? "Refunded amount (₹)" : draft.purchase ? "Paid amount (₹)" : "Received amount (₹)", "paid", old?.paid || 0, 'min="0" required')}
   ${select("Account", "account", accountOptions, old?.account || "cash")}</div>
   <div class="hint">${draft.ret ? "A return adjusts the party ledger. Enter any money refunded now." : "The remaining amount is posted to the party ledger."}</div>`
  }</div>
   <div class="summary"><div id="totals"></div><button class="btn btn-primary w-100" type="submit">${icon("ReceiptText")}${old ? "Save changes" : "Generate Bill"}</button></div></section></form>`
  );
}
function chooseParty(p) {
  let form = $("#billform").elements;
  draft.party = p.id;
  $("#partysearch").value = p.name;
  form.ship.value = p.name;
  $("#partylist").hidden = true;
}
function chooseItem(i) {
  draft.current = i;
  let f = $("#billform").elements;
  $("#itemsearch").value = i.name;
  $("#itemlist").hidden = true;
  const price = i.free ? 0 : draft.purchase ? i.buy : i.sell;
  f.lineprice.value = price == null ? "" : price / 100;
  f.lineprice.readOnly = i.free;
  $("#linehint").textContent =
    `${i.code} · ${i.type === "Service" ? "Service" : "Stock " + qty(i.stock) + " " + i.unit} · GST ${i.gst / 100}%${price == null ? " · Enter a price for this bill" : ""}`;
  f.lineqty.focus();
  f.lineqty.select();
}
async function inlineSave(table, data, after) {
  busy = true;
  try {
    let res = await api({ action: "save", table, data });
    accept(res);
    closeModal();
    after(key(db[table], res.result));
    toast("Saved");
  } finally {
    busy = false;
  }
}
function picker(type, list, fn, clear) {
  let el = $("#" + type + "search"),
    box = $("#" + type + "list"),
    index = 0,
    visible;
  function suggest(q) {
    let rows = list()
      .filter((r) =>
        (r.name + " " + (r.code || r.mobile || "")).toLowerCase().includes(q.trim().toLowerCase()),
      )
      .slice(0, 30);
    visible = rows;
    index = 0;
    box.innerHTML =
      rows
        .map(
          (r, i) =>
            `<button type="button" class="${i === 0 ? "focus" : ""}" data-idx="${i}">${esc(r.name)}<small>${esc(r.code ? r.code + " · " + r.unit : r.mobile || "Party #" + r.id)}</small></button>`,
        )
        .join("") +
      `<button class="text-link" type="button" data-do="new${type}">+ Add new ${type === "stock" ? "item" : type}</button>`;
    box.hidden = false;
  }
  el.onfocus = () => {
    el.select();
    suggest("");
  };
  el.onclick = () => {
    if (box.hidden) suggest(el.value);
  };
  el.oninput = () => {
    if (clear) clear();
    else if (type === "party") draft.party = null;
    else draft.current = null;
    suggest(el.value);
  };
  el.onkeydown = (e) => {
    if (e.key === "Escape") {
      box.hidden = true;
      e.stopPropagation();
    }
    if (box.hidden) {
      if (e.key === "Enter") e.preventDefault();
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      if (visible[index]) fn(visible[index]);
      return;
    }
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      index = Math.max(0, Math.min(visible.length - 1, index + (e.key === "ArrowDown" ? 1 : -1)));
      [...box.children].forEach((el, i) => el.classList.toggle("focus", i === index));
      box.children[index]?.scrollIntoView({ block: "nearest" });
    }
  };
  box.onmousedown = (e) => e.preventDefault();
  box.onclick = (e) => {
    let i = e.target.closest("[data-idx]")?.dataset.idx;
    if (i != null) fn(visible[+i]);
    box.hidden = true;
  };
  el.onblur = () =>
    setTimeout(() => {
      box.hidden = true;
    }, 150);
}
function addLine() {
  let f = $("#billform").elements,
    i = draft.current;
  if (!i) throw Error("Choose an item from the search results.");
  for (let n of ["lineqty", "lineprice"]) {
    if (!f[n].value || !f[n].checkValidity()) {
      f[n].focus();
      throw Error(
        n === "lineqty" ? "Enter a whole quantity from 1 to 9,000." : "Enter a valid price.",
      );
    }
  }
  draft.lines.push({
    item: i.id,
    name: i.name,
    unit: i.unit,
    free: i.free,
    qty: toInt(f.lineqty.value, 1000),
    price: i.free ? 0 : toInt(f.lineprice.value),
    gst: i.gst,
  });
  draft.current = null;
  $("#itemsearch").value = "";
  f.lineprice.value = "";
  f.lineqty.value = 1;
  $("#linehint").textContent = "Item added. Search for the next item.";
  $("#page-error").hidden = true;
  showLines();
  $("#itemsearch").focus();
  $("#itemlist").hidden = true;
}
function showLines() {
  $("#emptylines").hidden = !!draft.lines.length;
  $("#linesbody").innerHTML = draft.lines
    .map(
      (l, i) => `<tr>
    <td>${esc(l.name)}<small>${l.unit}${l.free ? " · FREE" : ""}</small></td>
    <td><input class="form-control" data-i="${i}" data-k="qty" aria-label="Quantity on line ${i + 1}" type="number" min="1" max="9000" step="1" inputmode="numeric" required value="${l.qty / 1000}"></td>
    <td><input class="form-control" data-i="${i}" data-k="price" aria-label="Price on line ${i + 1}" type="number" min="0" step="0.01" required value="${l.price / 100}" ${l.free ? "readonly" : ""}></td>
    <td>${l.gst / 100}%</td><td class="end" id="tax${i}"></td><td class="end" id="amount${i}"></td><td>${ib("Trash2", "rmline:" + i, "Remove line", "danger")}</td></tr>`,
    )
    .join("");
  updateBill();
}
const summaryRow = (l, v, bold = false) =>
  `<div class="sumrow ${bold ? "bold" : ""}"><span>${l}</span><span>${money(v)}</span></div>`;
function updateBill() {
  draft.lines.forEach((l, i) => {
    let t = calc(l);
    $("#tax" + i).textContent = money(t.tax);
    $("#amount" + i).textContent = money(t.amount);
  });
  let t = totals(draft.lines),
    f = $("#billform").elements,
    linked =
      draft.old && !draft.recordOnly ? draft.old.amount - draft.old.paid - draft.old.balance : 0;
  $("#totals").innerHTML =
    summaryRow("Taxable amount", t.base) +
    summaryRow("CGST", t.cgst) +
    summaryRow("SGST", t.sgst) +
    summaryRow("Total amount", t.amount, true) +
    (linked ? summaryRow("Other payments", linked) : "") +
    (draft.recordOnly ? "" : summaryRow("Balance", t.amount - toInt(f.paid.value) - linked));
}
function parseBillNumber(value, kind) {
  const prefix = ref({ kind, number: 1 }).split("-")[0] + "-";
  const text = value.trim().toUpperCase();
  const digits = text.startsWith(prefix) ? text.slice(prefix.length) : text;
  if (!/^[0-9]{1,9}$/.test(digits) || Number(digits) === 0)
    throw Error("Enter a number from 1 to 999999999, for example " + prefix + "0006.");
  return Number(digits);
}
function bindBillNumber(field) {
  function validate(format) {
    try {
      const number = parseBillNumber(field.value, draft.kind);
      const display = ref({ kind: draft.kind, number });
      if (format) field.value = display;
      if (db.bills.some((b) => b.kind === draft.kind && b.number === number && b.id !== draft.id))
        throw Error(display + " is already in use. Choose another bill number.");
      field.setCustomValidity("");
      return number;
    } catch (e) {
      field.setCustomValidity(e.message);
    }
  }
  field.onfocus = () => field.select();
  field.oninput = () => validate(false);
  field.onblur = () => validate(true);
  return () => validate(true);
}
function bindBill() {
  let form = $("#billform"),
    f = form.elements;
  const billNumber = bindBillNumber(f.billno);
  picker("party", () => db.parties, chooseParty);
  picker("item", () => db.items, chooseItem);
  f.date.onchange = () => {
    if (f.due && f.date.value) f.due.value = later(f.date.value);
  };
  for (let el of [f.lineqty, f.lineprice])
    el.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        try {
          addLine();
        } catch (e) {
          showError(e);
        }
      }
    };
  form.oninput = (e) => {
    let { i, k } = e.target.dataset;
    if (k) draft.lines[+i][k] = toInt(e.target.value, k === "qty" ? 1000 : 100);
    if (k || e.target.name === "paid") updateBill();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    try {
      if (!draft.party) throw Error("Select a party from the list.");
      if ($("#itemsearch").value.trim())
        throw Error("Add the selected item or clear the item search first.");
      const number = billNumber();
      if (number === undefined) {
        f.billno.reportValidity();
        return;
      }
      let { kind, party, lines, id } = draft;
      if (draft.reviewedTotal!=null && totals(lines).amount!==draft.reviewedTotal &&
          !confirm("The total changed after photo review. Generate this bill for "+money(totals(lines).amount)+"?")) return;
      const createRecords=party===-1||lines.some(l=>l.item<0);
      await save(
        {
          action: createRecords ? "scannedSale" : "save",
          ...(party===-1?{newParty:draft.newParty}:{}),
          table: "bills",
          id,
          data: {
            kind,
            number,
            party,
            lines,
            ship: f.ship.value,
            date: f.date.value,
            ...(draft.recordOnly
              ? {}
              : {
                  due: f.due.value,
                  paid: toInt(f.paid.value),
                  account: f.account.value,
                }),
          },
        },
        "Bill saved",
        (n) => "preview/" + n,
      );
    } catch (err) {
      showError(err);
    }
  };
  showLines();
}
async function billingClick(a, b) {
  switch (a) {
    case "scanbill":
      BillScan.open();
      break;
    case "newparty":
      partyForm(0, chooseParty);
      break;
    case "newitem":
      $("#itemlist").hidden = true;
      itemForm(0, chooseItem, false, draft.current ? "" : $("#itemsearch").value.trim());
      break;
    case "addline":
      addLine();
      break;
    case "rmline":
      draft.lines.splice(+b, 1);
      showLines();
      break;
    case "print":
      window.print();
      break;
    case "pdf":
      await downloadPDF(key(db.bills, +b));
      break;
    case "whatsapp":
      await shareBill(key(db.bills, +b));
      break;
    case "ledgerpay":
      entryForm(b === "pay" ? "pay" : "receive", 0, 0, +parts[1]);
      break;
  }
}
function indianWords(paise) {
  const ones =
    "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(
      " ",
    );
  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];
  function spell(n) {
    if (n < 20) return ones[n];
    for (const [v, label] of [
      [10000000, "Crore"],
      [100000, "Lakh"],
      [1000, "Thousand"],
      [100, "Hundred"],
    ]) {
      if (n >= v) return spell(Math.floor(n / v)) + " " + label + (n % v ? " " + spell(n % v) : "");
    }
    return tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : "");
  }
  return (
    spell(Math.floor(paise / 100)) +
    " Rupees" +
    (paise % 100 ? " and " + spell(paise % 100) + " Paise" : "") +
    " Only"
  );
}
function invoiceData(b) {
  let seller = b.seller,
    ret = b.kind.endsWith("Return");
  const title = {
    sale: "TAX INVOICE",
    purchase: "PURCHASE BILL",
    saleReturn: "SALES RETURN",
    purchaseReturn: "PURCHASE RETURN",
  }[b.kind];
  const head = ["S.NO", "ITEMS", "QTY.", "RATE", "TAX", "AMOUNT"];
  const rows = b.lines.map((l, i) => {
    let x = calc(l);
    return [
      String(i + 1),
      l.name,
      qty(l.qty) + " " + l.unit,
      fmt(x.rate / 100),
      fmt(x.tax / 100) + "\n(" + l.gst / 100 + "%)",
      fmt(x.amount / 100),
    ];
  });
  const subtotal = ["", "SUBTOTAL", qty(b.qty), "", fmt(b.tax / 100), fmt(b.amount / 100)];
  const amounts = [
    ["Taxable Amount", b.base],
    ...(b.split.length ? b.split : [{ rate: 0, cgst: 0, sgst: 0 }]).flatMap((s) => [
      ["CGST @" + s.rate + "%", s.cgst],
      ["SGST @" + s.rate + "%", s.sgst],
    ]),
    ["Total Amount", b.amount],
    ...(b.recordOnly
      ? []
      : [
          [
            ret ? "Refunded Amount" : b.kind === "sale" ? "Received Amount" : "Paid Amount",
            b.amount - b.balance,
          ],
          ["Balance", b.balance],
        ]),
  ];
  const terms = [
    b.recordOnly
      ? "1. This return records the goods listed above. No refund or credit has been posted."
      : "1. Goods once sold will not be taken back or exchanged",
    "2. All disputes are subject to " + seller.city + " jurisdiction only",
  ];
  const info = [
    ["Invoice No.", ref(b)],
    ["Invoice Date", dateText(b.date)],
    ...(b.recordOnly ? [] : [["Due Date", dateText(b.due)]]),
  ];
  return { title, head, rows, subtotal, amounts, terms, info, seller };
}
function preview() {
  let b = key(db.bills, +parts[1]);
  if (!b) return empty("Bill not found");
  let { title, head: cols, rows, subtotal, amounts, terms, info, seller: s } = invoiceData(b);
  let reverse = b.kind.startsWith("purchase");
  // Prepare while previewing so the file picker can open within the tap gesture.
  if (navigator.share && navigator.canShare) invoiceBlob(b).catch(() => {});
  return `<div class="previewbar">${button(reverse ? "Recent bills" : "Sales", reverse ? "go:recent" : "go:sales", "ChevronLeft", "outline")}<div class="spacer"></div>
   ${ib("Pencil", "go:bill/" + b.kind + "/" + b.id, "Edit bill")}${ib("Trash2", "delete:bills:" + b.id, "Delete bill", "danger")}
   ${b.balance && !b.kind.endsWith("Return") ? button("Record payment", "entry:" + (reverse ? "pay" : "receive") + ":" + b.id, "Wallet", "outline") : ""}
   ${button("Print", "print", "Printer", "outline")}${button("Download PDF", "pdf:" + b.id, "Download", "primary")}${button("Share on WhatsApp", "whatsapp:" + b.id, "MessageCircle", "success")}</div>
   <div class="paperwrap"><article class="paper">
     <div class="paper-title">${title}<span>DEMO ONLY</span></div>
     <div class="letterhead">${markHTML(s.name,activeLogo())}<div><b>${esc(s.name)}</b><div>${esc(s.address)}</div><div>Mobile: ${esc(s.mobile)} &nbsp; &nbsp; GSTIN: ${esc(s.gstin)}</div></div></div>
     <div class="strip">${info.map(([n, v]) => `<span>${n} <b>${v}</b></span>`).join("")}</div>
     <div class="addresses"><div>${reverse ? "SUPPLIER" : "BILL TO"}<b>${esc(b.customer)}</b>Place of Supply: Tamil Nadu</div><div>SHIP TO<b>${esc(b.ship)}</b></div></div>
     <table><thead><tr>${cols.map((l) => `<th>${l}</th>`).join("")}</tr></thead><tbody>
     ${[...rows, subtotal].map((row) => "<tr>" + row.map((v) => `<td>${esc(v).replace("\n", "<br>")}</td>`).join("") + "</tr>").join("")}</tbody></table>
     <div class="paperfoot"><div><b>TERMS AND CONDITIONS</b>${terms.map((x) => `<div>${esc(x)}</div>`).join("")}</div>
     <div>${amounts.map(([name, val]) => `<div class="paperamount ${["Total Amount", "Balance"].includes(name) ? "heavy" : ""}">${name}<span>${fmt(val / 100)}</span></div>`).join("")}</div></div>
     <div class="words">Total amount in words<br><b>${indianWords(b.amount)}</b></div>
     ${db.settings.signature?`<div class="invoiceSignature"><img src="${esc(db.settings.signature)}" alt="Signature"><b>Authorised Signatory</b></div>`:""}
   </article></div>`;
}
let libraries = {};
function loadLib(name) {
  if (!libraries[name])
    libraries[name] = new Promise((resolve, reject) => {
      let el = document.createElement("script");
      el.src = "/" + name + ".js";
      el.onload = resolve;
      el.onerror = () => {
        delete libraries[name];
        reject(Error("Could not load " + name + ". Try again."));
      };
      document.head.append(el);
    });
  return libraries[name];
}
async function makePDF(b) {
  await loadLib("pdf");
  await loadLib("table");
  const doc = new window.jspdf.jsPDF({ unit: "mm", format: "a4", compress: true });
  const { title, head, rows, subtotal, amounts, terms, info, seller: s } = invoiceData(b);
  const text = (str, x, y, size = 9, bold = false, align = "left") => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.text(str, x, y, { align });
  };
  const rule = (y, width = 0.25) => {
    doc.setLineWidth(width);
    doc.line(12, y, 198, y);
  };
  doc.setProperties({ title: ref(b) + " · " + s.name });
  text(title, 12, 15, 10, true);
  doc.rect(148, 10, 50, 7);
  text("DEMO ONLY", 173, 14.7, 8, true, "center");
  const image = typeof activeLogo==="function" ? activeLogo() : "";
  if (image.startsWith("data:")) {
    const props=doc.getImageProperties(image);
    const scale=Math.min(18.5/props.width,15/props.height);
    doc.addImage(image,"PNG",12+(18.5-props.width*scale)/2,21,props.width*scale,props.height*scale);
  } else {
    doc.setFillColor(30,40,73);
    doc.roundedRect(12,21,16,14,2,2,"F");
    doc.setTextColor(255);
    text(initials(s.name),20,30,13,true,"center");
    doc.setTextColor(0);
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  let business = doc.splitTextToSize(s.name, 162);
  text(business, 33, 26, 18, true);
  let y = 26 + business.length * 7;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  let address = doc.splitTextToSize(s.address, 162);
  text(address, 33, y);
  y += 4 * address.length + 1;
  text("Mobile: " + s.mobile + "       GSTIN: " + s.gstin, 33, y, 9, true);
  y += 4;
  doc.setFillColor(233);
  doc.rect(12, y, 186, 10, "F");
  rule(y, 0.9);
  info.forEach(([label, v], i) => text(label + "  " + v, 15 + i * 62, y + 6.4, 9, true));
  y += 10;
  text(b.kind.startsWith("purchase") ? "SUPPLIER" : "BILL TO", 14, y + 5, 8, true);
  text("SHIP TO", 108, y + 5, 8, true);
  doc.setFontSize(10);
  let cust = doc.splitTextToSize(b.customer, 86),
    ship = doc.splitTextToSize(b.ship, 86);
  text(cust, 14, y + 10, 10, true);
  text(ship, 108, y + 10, 10, true);
  text("Place of Supply: Tamil Nadu", 14, y + 11 + cust.length * 4.5, 8);
  let end = y + 15 + Math.max(cust.length, ship.length) * 4.5;
  doc.setLineWidth(0.2);
  doc.line(105, y, 105, end);
  doc.autoTable({
    startY: end,
    margin: { left: 12, right: 12, top: 14, bottom: 14 },
    head: [head],
    body: [...rows, subtotal],
    theme: "grid",
    showHead: "everyPage",
    rowPageBreak: "avoid",
    styles: {
      font: "helvetica",
      fontSize: 8.5,
      textColor: 0,
      lineColor: 30,
      lineWidth: 0.18,
      cellPadding: 2,
      halign: "right",
      valign: "middle",
    },
    headStyles: { fillColor: 235, textColor: 0, fontStyle: "bold" },
    columnStyles: {
      0: { cellWidth: 13, halign: "center" },
      1: { cellWidth: 68, halign: "left" },
      2: { cellWidth: 27 },
      3: { cellWidth: 23 },
      4: { cellWidth: 25 },
      5: { cellWidth: 30 },
    },
    didParseCell: (d) => {
      if (d.column.index === 1) d.cell.styles.halign = "left";
      if (d.section === "body" && d.row.index === rows.length) {
        d.cell.styles.fontStyle = "bold";
        d.cell.styles.fillColor = 240;
      }
    },
  });
  y = doc.lastAutoTable.finalY + 5;
  if (y + Math.min(amounts.length * 6, 210) + 22 > 283) {
    doc.addPage();
    y = 16;
  }
  text("TERMS AND CONDITIONS", 12, y + 1, 9, true);
  let ty = y + 7;
  for (let term of terms) {
    doc.setFontSize(8);
    let words = doc.splitTextToSize(term, 100);
    text(words, 12, ty, 8);
    ty += 4 * words.length + 1;
  }
  for (let [n, v] of amounts) {
    if (y > 275) {
      doc.addPage();
      y = 16;
      ty = y;
    }
    let heavy = n === "Balance" || n === "Total Amount";
    text(n, 123, y + 1, 9, heavy);
    text(fmt(v / 100), 197, y + 1, 9, heavy, "right");
    y += 6;
  }
  y = Math.max(y, ty) + 1;
  if (y > 262) {
    doc.addPage();
    y = 16;
  }
  rule(y);
  text("Total amount in words", 12, y + 5, 8);
  const signature=typeof db!=="undefined" && db?.settings?.signature;
  text(doc.splitTextToSize(indianWords(b.amount), signature?120:168), 12, y + 10, 9, true);
  if(signature){
    const props=doc.getImageProperties(signature);
    const scale=Math.min(44/props.width,15/props.height);
    const w=props.width*scale,h=props.height*scale;
    doc.addImage(signature,"PNG",171-w/2,y+17-h,w,h);
    text("Authorised Signatory",171,y+21,9,true,"center");
  }
  for (let i = 1; i <= doc.getNumberOfPages(); i++) {
    doc.setPage(i);
    text(ref(b) + "    " + i + " / " + doc.getNumberOfPages(), 198, 290, 8, false, "right");
  }
  return doc;
}
const invoiceFiles = new WeakMap();
function invoiceBlob(b) {
  if (!invoiceFiles.has(b)) {
    const pdf = makePDF(b)
      .then((doc) => doc.output("blob"))
      .catch((err) => {
        invoiceFiles.delete(b);
        throw err;
      });
    invoiceFiles.set(b, pdf);
  }
  return invoiceFiles.get(b);
}
function invoiceFilename(b) {
  const suffix = " - " + ref(b) + ".pdf";
  const name = (b.customer || "")
    .normalize("NFC")
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "");
  // Keep the bill number intact on filesystems with a 255-byte filename limit.
  let party = "";
  for (const char of name) {
    if (new Blob([party, char, suffix]).size > 240) break;
    party += char;
  }
  return (party.trimEnd() || "Party") + suffix;
}
async function downloadPDF(b) {
  download(await invoiceBlob(b), invoiceFilename(b), "application/pdf");
}
function pdfFallback(b, blob, filename) {
  const mobile = key(db.parties, b.party)?.mobile || "";
  const url = /^[0-9]{10}$/.test(mobile)
    ? "https://wa.me/91" + mobile
    : "https://web.whatsapp.com/";
  download(blob, filename, "application/pdf");
  modal(
    "Share PDF on WhatsApp",
    `<p><strong>${esc(filename)}</strong> is ready. Your browser couldn’t attach the file directly.</p>
    <p>Open WhatsApp${mobile ? "" : " and select the recipient"}. Choose <strong>Attach → Document</strong> and select the PDF from Downloads.</p>
    <div class="actions">
    ${button("Download again", "pdf:" + b.id, "Download", "outline")}
    <a class="btn btn-success" href="${url}" target="_blank" rel="noopener noreferrer">Open WhatsApp</a>
    </div>`,
  );
}
async function shareBill(b) {
  const filename = invoiceFilename(b);
  const blob = await invoiceBlob(b);
  if (typeof File === "function" && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: "application/pdf" });
      const payload = { files: [file] };
      if (navigator.canShare(payload)) {
        await navigator.share(payload);
        return;
      }
    } catch (err) {
      if (err.name === "AbortError") return;
    }
  }
  pdfFallback(b, blob, filename);
}
