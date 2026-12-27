// Parse portal text locally. Never retain the copied page or infer a phone from an ID.
globalThis.GstDetails = (() => {
  const format = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]{3}$/;
  function extract(text, gstin) {
    const ids = new Set(
      text.toUpperCase().match(/\b[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]{3}\b/g) || [],
    );
    if (!format.test(gstin) || ids.size !== 1 || !ids.has(gstin))
      throw Error("Copy one taxpayer result including the same GSTIN entered above.");
    const lines = text
      .replace(/\u00a0/g, " ")
      .split(/[\r\n\t]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    const labels =
      /^(legal name of (?:the )?business|legal name|trade name(?: of (?:the )?business)?|mobile(?:\s*(?:number|no\.?))?|contact (?:number|no\.?))\s*(?:[:–-]\s*|$)/i;
    const values = { legal: new Set(), trade: new Set(), mobile: new Set() };
    for (let n = 0; n < lines.length; n++) {
      const match = lines[n].match(labels);
      if (!match) continue;
      const value = (lines[n].slice(match[0].length) || lines[n + 1] || "").trim();
      if (
        !value ||
        labels.test(value) ||
        /^(?:NA|N\/A|NONE|NULL|NIL|-+|not available|GSTIN.*|effective date.*|date of .*|constitution of .*|taxpayer type.*|principal place.*|administrative office.*|registration date.*|nature of .*)$/i.test(
          value,
        )
      )
        continue;
      const kind = match[1].toLowerCase();
      if (/^(mobile|contact)/.test(kind)) {
        const digits = value.replace(/[\s()-]/g, "").replace(/^\+?91(?=\d{10}$)/, "");
        if (/^[6-9]\d{9}$/.test(digits)) values.mobile.add(digits);
      } else if (
        value.length <= 120 &&
        /[\p{L}]/u.test(value) &&
        !format.test(value.toUpperCase())
      ) {
        values[kind.startsWith("trade") ? "trade" : "legal"].add(value);
      }
    }
    const single = (set) => (set.size === 1 ? [...set][0] : "");
    const name = single(values.trade) || single(values.legal),
      mobile = single(values.mobile);
    if (!name && !mobile)
      throw Error(
        "No labelled business name or full mobile number found. Enter the details manually.",
      );
    return { name, mobile };
  }
  function matchSaved(rows, id, gstin) {
    const found = rows.filter((p) => p.id !== id && p.gstin?.toUpperCase() === gstin);
    if (found.length !== 1) return null;
    return { name: found[0].name, mobile: found[0].mobile || "" };
  }
  return { format, extract, matchSaved };
})();

const gstConnection = {enabled:()=>false};
