/* ==========================================================================
   NJ WealthGenix — statement upload (PDF and .zip)
   Reads a Consolidated Account Statement (CAMS / KFintech mutual fund CAS, or
   the NSDL / CDSL depository CAS) inside the browser with pdf.js. The PDF is
   never uploaded. Parsed holdings are turned into the same shape the manual
   form produces, so the rules engine treats them like any other portfolio.
   ========================================================================== */
(function (root) {
  "use strict";
  const CFG = root.XRAY_CONFIG;
  const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const num = s => +String(s || "0").replace(/,/g, "");
  const date = s => { const m = /(\d{2})-([A-Za-z]{3})-(\d{4})/.exec(s || ""); return m ? new Date(+m[3], MON[m[2].toLowerCase()], +m[1]) : null; };

  // ---------------------------------------------------------- pdf.js loader
  let pdfjs = null;
  function loadPdfJs() {
    if (pdfjs) return Promise.resolve(pdfjs);
    return new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.src = "vendor/pdfjs/pdf.min.js";
      s.onload = () => { pdfjs = root.pdfjsLib; pdfjs.GlobalWorkerOptions.workerSrc = "vendor/pdfjs/pdf.worker.min.js"; ok(pdfjs); };
      s.onerror = () => fail(new Error("Could not load the PDF reader"));
      document.head.appendChild(s);
    });
  }

  // Extract text line by line (pdf.js gives positioned fragments).
  async function pdfText(data, password) {
    const lib = await loadPdfJs();
    const doc = await lib.getDocument({ data, password: password || undefined }).promise;
    const lines = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const rows = new Map();
      tc.items.forEach(it => {
        const y = Math.round(it.transform[5]);
        const key = [...rows.keys()].find(k => Math.abs(k - y) <= 2) ?? y;
        if (!rows.has(key)) rows.set(key, []);
        rows.get(key).push({ x: it.transform[4], s: it.str });
      });
      [...rows.entries()].sort((a, b) => b[0] - a[0]).forEach(([, its]) => {
        lines.push(its.sort((a, b) => a.x - b.x).map(i => i.s).join(" ").replace(/\s+/g, " ").trim());
      });
    }
    return lines.filter(Boolean).join("\n");
  }

  // ---------------------------------------------------------- parsing
  const CATS = [
    [/arbitrage/i, "Arbitrage"], [/overnight/i, "Overnight"], [/liquid/i, "Liquid"],
    [/balanced advantage|dynamic asset/i, "Balanced Advantage"], [/elss|tax ?saver/i, "ELSS"],
    [/index|nifty|sensex|etf/i, "Index"], [/small ?cap/i, "Small Cap"], [/mid ?cap/i, "Mid Cap"],
    [/flexi ?cap|multi ?cap/i, "Flexi Cap"], [/value|contra/i, "Value"], [/large ?cap|bluechip|top 100/i, "Large Cap"],
    [/bond|debt|gilt|income|credit/i, "Corporate Bond"], [/infra|thematic|sector|banking|pharma|technology|consumption/i, "Thematic"],
  ];
  const guessCategory = n => (CATS.find(([re]) => re.test(n)) || [0, "Flexi Cap"])[1];
  const EQ = { "Arbitrage": 0, "Overnight": 0, "Liquid": 0, "Corporate Bond": 0, "Balanced Advantage": .6, "Index": 1 };
  const TYPE = c => (["Arbitrage", "Overnight", "Liquid", "Corporate Bond"].includes(c) ? "debt" : c === "Balanced Advantage" ? "hybrid" : "equity");
  const cleanName = n => n.replace(/\s*\((Non-)?Demat\)\s*/i, " ").split(/\s+-\s+/)[0].replace(/\s+/g, " ").trim();
  const yearsBetween = (a, b) => Math.max(0.1, Math.round(((b - a) / (365.25 * 864e5)) * 10) / 10);

  // SIP instalments of the last 35 days before the statement date, in rupees: "05-Nov-2026 Purchase - Systematic 5,000.00 ...".
  function sipOf(block, asOf) {
    return block.split("\n").reduce((s, line) => {
      const m = /^\s*(\d{2}-[A-Za-z]{3}-\d{4})\s+(.*?)\s([\d,]+\.\d{2,4})(?:\s|$)/.exec(line), d = m && date(m[1]);
      return d && asOf - d >= 0 && asOf - d <= 35 * 864e5 && /\bsip\b|systematic/i.test(m[2]) && !/withdraw|transfer|reject|revers|bounce/i.test(m[2]) ? s + num(m[3]) : s;
    }, 0);
  }

  function parse(text) {
    const out = { source: null, investor: "", pan: "", asOf: null, holdings: [], notes: [], sip: 0 };
    const nameLine = /^(?:Name\s*:?\s*)?([A-Z][A-Z .]{3,40})$/m.exec(text.split(/PAN\s*:/i)[0].split("\n").slice(-4).join("\n"));
    if (nameLine) out.investor = nameLine[1].trim().replace(/\b\w+/g, w => w[0] + w.slice(1).toLowerCase());
    const pan = /PAN\s*:\s*([A-Z]{5}\d{4}[A-Z])/.exec(text); if (pan) out.pan = pan[1];

    // CAMS / KFintech mutual fund CAS: one block per scheme ending in "Closing Unit Balance".
    const parts = text.split(/Closing Unit Balance\s*:?/i);
    if (parts.length > 1) out.source = /kfin/i.test(text) && !/cams/i.test(text) ? "KFintech CAS" : "CAMS / KFintech CAS";
    for (let i = 0; i < parts.length - 1; i++) {
      const head = parts[i], tail = parts[i + 1].split("\n").slice(0, 3).join(" ");
      const schemes = [...head.matchAll(/(?:^|\n)\s*(?:[A-Z0-9]{2,10}-)?([^\n]+?)\s*-\s*ISIN\s*:\s*([A-Z0-9]{12})\s*(?:\(\s*Advisor\s*:\s*([A-Z0-9-]+)\s*\))?/g)];
      if (!schemes.length) continue;
      const sc = schemes[schemes.length - 1];
      const block = head.slice(sc.index);
      const cost = /Total\s+Cost\s+Value\s*:?\s*(?:INR\s*)?([\d,]+\.?\d*)/i.exec(tail);
      const mv = /Market\s+Value\s+on\s+(\d{2}-[A-Za-z]{3}-\d{4})\s*:?\s*(?:INR\s*)?([\d,]+\.?\d*)/i.exec(tail);
      if (!mv) continue;
      const asOf = date(mv[1]); out.asOf = out.asOf || asOf;
      const dates = [...block.matchAll(/\b(\d{2}-[A-Za-z]{3}-\d{4})\b/g)].map(m => date(m[1])).filter(Boolean);
      const first = dates.length ? new Date(Math.min(...dates)) : null;
      const value = num(mv[2]), invested = cost ? num(cost[1]) : value;
      out.holdings.push({ kind: "mf", raw: cleanName(sc[1]), isin: sc[2], advisor: sc[3] || "", invested, value,
        years: first ? yearsBetween(first, asOf) : 3, ...(first ? {} : { yearsKnown: false }), costKnown: !!cost });
      out.sip += sipOf(block, asOf);
    }

    // NSDL / CDSL depository CAS: "ISIN  NAME  QTY  PRICE  VALUE" rows.
    const demat = [...text.matchAll(/^\s*(IN[EF][A-Z0-9]{9})\s+(.+?)\s+([\d,]+(?:\.\d+)?)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})(?:\s+([\d,]+\.\d{2}))?\s*$/gm)];
    if (demat.length) out.source = out.source ? out.source + " + NSDL/CDSL" : "NSDL / CDSL CAS";
    demat.forEach(m => {
      const [, isin, name, , , value, cost] = m;
      const v = num(value), c = cost ? num(cost) : v;
      const nm = name.replace(/\s+/g, " ").trim();
      let kind = isin.startsWith("INF") ? "mf" : "stock";
      if (/sovereign gold|\bsgb\b|gold bond|gold etf/i.test(nm)) kind = "gold";
      else if (/\bncd\b|bond|debenture/i.test(nm)) kind = "bond";
      const KEEP = /^(HDFC|ICICI|SBI|ITC|TCS|NTPC|ONGC|GAIL|LIC|HCL|IDFC|UPL|ABB|MRF|BHEL|SGB|NCD|ETF)$/;
      const pretty = nm.replace(/\b(LIMITED|LTD)\b\.?/i, "").replace(/\b\w+/g, w => KEEP.test(w) || w.length <= 3 ? w : w[0] + w.slice(1).toLowerCase()).trim();
      const h = { kind, raw: pretty, isin, invested: c, value: v, years: 1, yearsKnown: false, costKnown: !!cost };
      if (kind === "bond") { const r = /(\d+(?:\.\d+)?)\s*%/.exec(nm); Object.assign(h, { rate: r ? +r[1] : 7.5, rating: "AAA", maturity: 3 }); }
      out.holdings.push(h);
    });
    if (out.holdings.some(h => !h.costKnown)) out.notes.push("cost");
    return out;
  }

  // ---------------------------------------------------------- map to funds
  const norm = s => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\b(fund|plan|direct|regular|growth|option|scheme|the)\b/g, " ").replace(/\s+/g, " ").trim();
  async function resolve(parsed, { live }) {
    const njArn = (CFG.njArn || "").toUpperCase();
    const res = [];
    for (const h of parsed.holdings) {
      const viaNJ = !!(njArn && h.advisor && h.advisor.toUpperCase() === njArn);
      if (h.kind !== "mf") { res.push({ ...h, name: h.raw, issuer: h.raw, viaNJ }); continue; }
      const n = norm(h.raw);
      let f = null;
      if (h.code && live && root.XRayData) { // MF Central: the server matched the ISIN to AMFI's scheme code
        try { f = await root.XRayData.addScheme(h.code); } catch (_) { /* match by name below */ }
      }
      f = f || CFG.funds.find(x => norm(x.name) === n) || CFG.funds.find(x => n.includes(norm(x.name)) || norm(x.name).includes(n));
      if (!f && live && root.XRayData) {
        try {
          const rows = await root.XRayData.search(h.raw);
          const pick = rows.find(r => /direct/i.test(r.name) && /growth/i.test(r.name)) || rows[0];
          if (pick) f = await root.XRayData.addScheme(pick.code);
        } catch (_) { /* fall through to an estimate */ }
      }
      if (!f) {
        const category = guessCategory(h.raw), own = h.years >= 1 && h.invested ? (Math.pow(h.value / h.invested, 1 / h.years) - 1) * 100 : 0;
        f = { id: "cas-" + h.isin, name: h.raw, amc: h.raw.split(" ")[0] + " MF", nj: /^nj\b/i.test(h.raw), category, type: TYPE(category),
          equity: EQ[category] ?? .96, ter: CFG.categoryTER[category] ?? 1, terKnown: false, cagr3: Math.round(own * 10) / 10, noRecord: !(h.years >= 1 && h.invested && h.costKnown !== false), cagr5: null,
          risk: "", top: [], fromCas: true };
        if (!CFG.funds.some(x => x.id === f.id)) CFG.funds.push(f);
      }
      res.push({ kind: "mf", fund: f.id, name: f.name, invested: h.invested, value: h.value, years: h.years, ...(h.yearsKnown === false ? { yearsKnown: false } : {}), viaNJ, nj: f.nj || viaNJ });
    }
    return res;
  }

  async function read(data, password, opts = {}) {
    const text = await pdfText(data, password);
    const parsed = parse(text);
    parsed.holdings = await resolve(parsed, opts);
    return parsed;
  }

  // ---------------------------------------------------------- document check
  // What the scan needs from a statement. `need: false` fields help but are optional.
  const FIELDS = [
    { key: "holder",   need: true,  re: /\b[A-Z]{5}\d{4}[A-Z]\b|\bPAN\b/ },
    { key: "holdings", need: true,  re: /mutual fund|\bscheme\b|\bfund\b.{0,40}(growth|direct|regular|idcw|dividend)|equity shares|\bSGB\b|sovereign gold|\bNCD\b|debenture|\bETF\b/i },
    { key: "ids",      need: true,  re: /\bIN[EF][A-Z0-9]{9}\b|folio\s*(no|number|:)|\bDP\s*ID\b|client\s*id|\bBO\s*ID\b/i },
    { key: "units",    need: true,  re: /\bunits?\b|unit balance|\bquantity\b|\bqty\b|\bshares held\b/i },
    { key: "value",    need: true,  re: /market value|current value|valuation|\bNAV\b|closing price/i },
    { key: "date",     need: true,  re: /\b\d{2}[-\/ ](?:[A-Za-z]{3}|\d{2})[-\/ ]\d{4}\b/ },
    { key: "cost",     need: false, re: /cost value|purchase value|invested amount|acquisition cost|avg\.? ?(cost|price)|buy value/i },
  ];
  // Common documents people upload by mistake, most specific first.
  const KINDS = [
    ["contract-note", /contract note/i],
    ["capital-gains", /capital gains? (statement|report)|realised gain/i],
    ["form16-itr", /form\s*(no\.?)?\s*16\b|income tax return|\bITR-?\d\b|assessment year/i],
    ["salary-slip", /pay\s*slip|salary slip|basic (pay|salary)|gross earnings|net pay/i],
    ["credit-card", /credit card|minimum amount due|total amount due/i],
    ["loan", /loan account|\bEMI\b|outstanding principal|sanction letter/i],
    ["insurance", /policy (number|no)|sum assured|premium (amount|due)|insured/i],
    ["bank-statement", /savings account|current account|\bIFSC\b|opening balance|withdrawals?|cheque|narration/i],
    ["invoice", /tax invoice|\bGSTIN\b|bill to|invoice (no|number|date)|amount payable/i],
    ["identity", /aadhaa?r|passport|driving licen[cs]e|voter id|permanent account number card|date of birth/i],
  ];
  const REGISTRAR = /\bCAMS\b|computer age management|kfin|karvy|\bNSDL\b|\bCDSL\b|central depository|national securities depository/i;

  function inspect(text) {
    const t = text || "";
    const found = FIELDS.filter(x => x.re.test(t)).map(x => x.key);
    const missing = FIELDS.filter(x => x.need && !found.includes(x.key)).map(x => x.key);
    let kind;
    if (t.replace(/\s/g, "").length < 40) kind = "scanned";
    else if (REGISTRAR.test(t) && found.includes("ids") && found.includes("units")) kind = "statement-unread";
    else kind = (KINDS.find(([, re]) => re.test(t)) || ["unknown"])[0];
    return { kind, found, missing };
  }

  const isPdf = buf => { const b = new Uint8Array(buf, 0, Math.min(1024, buf.byteLength)); return new TextDecoder("latin1").decode(b).includes("%PDF-"); };

  /**
   * Check and read any number of uploads (PDFs and .zip archives).
   * files: [{ name, data: ArrayBuffer }]. Every document is validated first;
   * only the ones that carry holdings feed the analysis.
   * Returns { docs: [{ name, status, kind, found, missing, holdings, source }], holdings, investor, pan, asOf, source, notes }.
   */
  async function readMany(files, password, opts = {}) {
    const docs = [], pdfs = [];
    for (const f of files) {
      const x = root.XRayZip ? root.XRayZip.ext(f.name) : "";
      if (root.XRayZip && (x === "zip" || root.XRayZip.isZip(f.data))) {
        try {
          const z = await root.XRayZip.unpack(f.data, e => e === "pdf");
          z.files.forEach(e => pdfs.push({ name: e.name, data: e.data, from: f.name }));
          z.skipped.forEach(e => docs.push({ name: e.name, from: f.name, status: e.reason === "format" ? "format" : "zip-" + e.reason }));
          if (!z.files.length && !z.skipped.length) docs.push({ name: f.name, status: "zip-empty" });
        } catch (e) { docs.push({ name: f.name, status: "zip-" + (e.code || "corrupt") }); }
      } else if (x === "pdf" || isPdf(f.data)) pdfs.push(f);
      else docs.push({ name: f.name, status: "format" });
    }
    const all = { docs, holdings: [], investor: "", pan: "", asOf: null, sources: [], notes: [], sip: 0 };
    const seen = new Set();
    for (const f of pdfs) {
      const d = { name: f.name, from: f.from };
      docs.push(d);
      if (!isPdf(f.data)) { d.status = "unreadable"; continue; }
      let text;
      try { text = await pdfText(f.data.slice(0), password); }
      catch (e) {
        d.status = e && e.name === "PasswordException" ? (e.code === 2 ? "wrong-password" : "password") : "unreadable";
        continue;
      }
      const p = parse(text);
      const fresh = p.holdings.filter(h => { const k = (h.isin || h.raw) + "|" + Math.round(h.value); if (seen.has(k)) return false; seen.add(k); return true; });
      if (!p.holdings.length) { Object.assign(d, { status: "rejected" }, inspect(text)); continue; }
      Object.assign(d, { status: "ok", holdings: p.holdings.length, source: p.source });
      all.holdings.push(...fresh);
      if (fresh.length) all.sip += p.sip;
      all.investor = all.investor || p.investor; all.pan = all.pan || p.pan;
      if (p.asOf && (!all.asOf || p.asOf > all.asOf)) all.asOf = p.asOf;
      if (p.source && !all.sources.includes(p.source)) all.sources.push(p.source);
      p.notes.forEach(n => { if (!all.notes.includes(n)) all.notes.push(n); });
    }
    all.source = all.sources.join(" + ");
    all.holdings = await resolve(all, opts);
    return all;
  }

  root.XRayCAS = { resolve, read, readMany, parse, pdfText, inspect, FIELDS };
})(window);
