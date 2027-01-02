// Builds web/mock/nj-book.json: the MOCK "NJ data API" behind the E-Wealth
// client and Partner roles. Every person, folio, SIP and transaction here is
// FICTIONAL demo data. Each client's scan snapshot is computed by the same
// engine the website uses (js/engine.js + js/rulebook.js), so the numbers the
// partner AI quotes match what the report shows.
//   Run from the repo root:  node web/shared/scripts/build-nj-mock.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const web = p => path.join(root, "web", "shared", p);
const ctx = { console, location: { search: "", protocol: "http:" }, URLSearchParams, localStorage: { getItem() { return null; }, setItem() {} },
  document: { addEventListener() {}, documentElement: { setAttribute() {} } }, CustomEvent: class {}, dispatchEvent() {} };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ["js/config.js", "js/engine.js", "js/rulebook.js", "js/rules.js"]) vm.runInContext(fs.readFileSync(web(f), "utf8"), ctx, { filename: f });
const CFG = ctx.XRAY_CONFIG, E = ctx.XRayEngine, R = ctx.XRayRules;
const AS_OF = "2026-12-10";

// ---------------------------------------------------------------- partners
const partners = [
  // The partner everyone sees: the one in js/config.js. Fill in firm, city, arn and euin to show them.
  { id: "P1001", name: CFG.partners[0].name, firm: "", city: "", arn: "", euin: "", token: "demo-partner" },
  { id: "P1002", name: "Rahul Mehta", firm: "Mehta Financial Services", city: "Mumbai", arn: "ARN-000001", euin: "E000002", token: "demo-partner-other", demo: false },
];

// ---------------------------------------------------------------- clients
// source: "nj" = held through NJ (visible to NJ directly), "shared" = outside
// holding the client shared through a scan / CAS upload (with consent).
// sip on an MF holding = the monthly SIP running in it.
const mf = (fund, invested, value, years, extra = {}) => ({ fund, invested, value, years, ...extra });
const clients = [
  { id: "C2001", partner: "P1001", name: "Arjun Desai", age: 45, city: "Mumbai", avatar: "AD", since: "2016-04-12", pan: "AXXPD1234A",
    risk: "Aggressive", relationship: "client", ewealth: "demo-ewealth-arjun",
    goal: { name: "Retirement corpus", amount: 30000000, years: 15 },
    holdings: [
      mf("nj-flexi", 1200000, 1780000, 3, { source: "nj", sip: 30000, sipDay: 5, folio: "NJ-91002" }),
      mf("nj-elss", 450000, 690000, 3, { source: "nj", sip: 12500, sipDay: 10, folio: "NJ-91003" }),
      mf("nj-baf", 800000, 1030000, 3, { source: "nj", sip: 17500, sipDay: 5, folio: "NJ-91004" }),
      mf("nj-arb", 400000, 455000, 2, { source: "nj", folio: "NJ-91005" }),
    ] },
  { id: "C2002", partner: "P1001", name: "Meera Nair", age: 38, city: "Bengaluru", avatar: "MN", since: "2021-08-02", pan: "BXXPN5678B",
    risk: "Moderately Aggressive", relationship: "client", ewealth: "demo-ewealth-meera",
    goal: { name: "Child's education", amount: 12000000, years: 8 },
    holdings: [
      mf("nj-flexi", 400000, 560000, 3, { source: "nj", sip: 15000, sipDay: 7, folio: "NJ-72110" }),
      mf("vertex-mid", 300000, 470000, 3, { source: "shared", sip: 5000, sharedOn: "2026-11-21" }),
      mf("atlas-infra", 250000, 268000, 3, { source: "shared", sharedOn: "2026-11-21" }),
      mf("crest-elss", 150000, 186000, 3, { source: "shared", sip: 5000, sharedOn: "2026-11-21" }),
      mf("meridian-cb", 300000, 352000, 3, { source: "shared", sip: 5000, sharedOn: "2026-11-21" }),
    ] },
  { id: "C2003", partner: "P1001", name: "Kavita Joshi", age: 63, city: "Surat", avatar: "KJ", since: "2012-01-19", pan: "CXXPJ9012C",
    risk: "Conservative", relationship: "client", ewealth: "demo-ewealth-kavita", swp: 40000,
    goal: { name: "Monthly income in retirement", amount: 9000000, years: 2 },
    holdings: [
      mf("nj-baf", 1500000, 1820000, 3, { source: "nj", folio: "NJ-30411" }),
      mf("pinnacle-small", 500000, 720000, 3, { source: "nj", viaNJ: true, folio: "PN-55102" }),
      mf("atlas-infra", 400000, 410000, 3, { source: "nj", viaNJ: true, folio: "AT-88120" }),
      mf("nj-arb", 900000, 1010000, 2, { source: "nj", folio: "NJ-30412" }),
      { kind: "fd", name: "Sunrise Finance FD", issuer: "Sunrise Finance", rating: "A", rate: 9.1, maturity: 2, invested: 800000, value: 860000, years: 1, source: "nj", viaNJ: true },
    ] },
  { id: "C2004", partner: "P1001", name: "Rohan Patel", age: 29, city: "Ahmedabad", avatar: "RP", since: "2023-02-14", pan: "DXXPP3456D",
    risk: "Aggressive", relationship: "client", ewealth: "demo-ewealth-rohan",
    goal: { name: "Home down payment", amount: 2500000, years: 5 },
    sipStatus: { "nj-elss": "stopped" }, bounced: 2,
    holdings: [
      mf("nj-elss", 180000, 214000, 2, { source: "nj", sip: 8000, sipDay: 5, folio: "NJ-64031" }),
      mf("nj-flexi", 240000, 292000, 2, { source: "nj", sip: 10000, sipDay: 5, folio: "NJ-64032" }),
      mf("vertex-mid", 90000, 118000, 2, { source: "nj", viaNJ: true, sip: 4000, sipDay: 15, folio: "VX-20019" }),
      { kind: "stock", name: "Infosys", invested: 120000, value: 112000, years: 1, source: "nj", viaNJ: true },
    ] },
  { id: "C2005", partner: "P1001", name: "Farhan Shaikh", age: 35, city: "Pune", avatar: "FS", since: "2019-06-30", pan: "EXXPS7890E",
    risk: "Moderate", relationship: "client", ewealth: "demo-ewealth-farhan",
    goal: { name: "Child's higher studies", amount: 8000000, years: 10 },
    holdings: [
      mf("nj-overnight", 1400000, 1460000, 1, { source: "nj", folio: "NJ-51007" }),
      mf("nj-flexi", 300000, 402000, 3, { source: "nj", sip: 10000, sipDay: 1, folio: "NJ-51008" }),
      mf("orbit-n50", 200000, 262000, 3, { source: "nj", viaNJ: true, sip: 5000, sipDay: 1, folio: "OR-77031" }),
    ] },
  { id: "C2006", partner: "P1001", name: "Dev Malhotra", age: 52, city: "Surat", avatar: "DM", since: "2014-11-03", pan: "FXXPM2468F",
    risk: "Moderate", relationship: "client", ewealth: "demo-ewealth-dev",
    goal: { name: "Retirement corpus", amount: 20000000, years: 6 },
    holdings: [
      mf("nj-flexi", 1600000, 2380000, 3, { source: "nj", sip: 25000, sipDay: 10, folio: "NJ-22019" }),
      mf("vertex-mid", 900000, 1410000, 3, { source: "nj", viaNJ: true, sip: 15000, sipDay: 10, folio: "VX-11820" }),
      mf("pinnacle-small", 700000, 1090000, 3, { source: "nj", viaNJ: true, folio: "PN-40177" }),
      { kind: "stock", name: "HDFC Bank", invested: 600000, value: 820000, years: 3, source: "nj", viaNJ: true },
      { kind: "stock", name: "Reliance Industries", invested: 500000, value: 610000, years: 3, source: "nj", viaNJ: true },
      { kind: "bond", name: "Coastal Infra 10.5% bond", issuer: "Coastal Infra", rating: "BBB", rate: 10.5, maturity: 9, invested: 500000, value: 505000, years: 1, source: "nj", viaNJ: true },
      { kind: "gold", name: "Sovereign Gold Bond", invested: 300000, value: 470000, years: 4, source: "nj", viaNJ: true },
    ] },
  { id: "C2007", partner: "P1001", name: "Ishaan Rao", age: 41, city: "Surat", avatar: "IR", since: "2020-03-09", pan: "GXXPR1357G",
    risk: "Moderately Aggressive", relationship: "client", ewealth: "demo-ewealth-ishaan",
    goal: { name: "Daughter's wedding", amount: 4000000, years: 7 },
    holdings: [
      mf("nj-flexi", 500000, 690000, 3, { source: "nj", sip: 12000, sipDay: 20, folio: "NJ-80551" }),
      mf("apex-blue", 450000, 552000, 3, { source: "nj", viaNJ: true, sip: 8000, sipDay: 20, folio: "AP-31002" }),
      mf("horizon-lc", 400000, 482000, 3, { source: "nj", viaNJ: true, folio: "HZ-31770" }),
      mf("nj-baf", 300000, 352000, 2, { source: "nj", sip: 5000, sipDay: 20, folio: "NJ-80552" }),
    ] },
  { id: "C2008", partner: "P1001", name: "Riya Kapoor", age: 32, city: "Surat", avatar: "RK", since: "2026-12-02", pan: "HXXPK8642H",
    risk: "Not profiled", relationship: "lead", leadSource: "WealthGenix scan (booked a call)",
    goal: { name: "Home down payment", amount: 5000000, years: 3 },
    holdings: CFG.samples.find(s => s.id === "riya").holdings.map(h => ({ ...h, source: "shared", sharedOn: "2026-12-02" }))
      .map((h, i) => (i < 3 ? { ...h, sip: [10000, 8000, 7000][i] } : h)) },
  // Another partner's book, never offered on the site: tests check that nobody else can see it.
  { id: "C3001", partner: "P1002", name: "Neha Agarwal", age: 34, city: "Mumbai", avatar: "NA", since: "2022-05-18", pan: "JXXPA1122J",
    risk: "Moderate", relationship: "client", ewealth: "demo-ewealth-neha",
    goal: { name: "Home upgrade", amount: 6000000, years: 6 },
    holdings: [ mf("nj-flexi", 600000, 760000, 3, { source: "nj", sip: 15000, sipDay: 3, folio: "NJ-10001" }), mf("nj-arb", 300000, 330000, 2, { source: "nj", folio: "NJ-10002" }) ] },
  { id: "C3002", partner: "P1002", name: "Sameer Khan", age: 47, city: "Mumbai", avatar: "SK", since: "2018-09-27", pan: "KXXPK3344K",
    risk: "Aggressive", relationship: "client", ewealth: "demo-ewealth-sameer",
    goal: { name: "Retirement corpus", amount: 25000000, years: 12 },
    holdings: [ mf("nj-elss", 300000, 410000, 3, { source: "nj", sip: 12500, sipDay: 8, folio: "NJ-10101" }), mf("vertex-mid", 700000, 1050000, 3, { source: "nj", viaNJ: true, sip: 20000, sipDay: 8, folio: "VX-10102" }) ] },
];

// ---------------------------------------------------------------- helpers
const fundOf = id => CFG.funds.find(f => f.id === id);
const KIND = { mf: "Mutual fund", stock: "Stock", ipo: "IPO", bond: "Bond", fd: "Fixed deposit", gold: "Gold" };
const ENGINE_KEYS = ["fund", "kind", "name", "issuer", "rating", "rate", "maturity", "invested", "value", "years", "viaNJ"];
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const addMonths = (iso, m) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + m); return d.toISOString().slice(0, 10); };

function describe(h) {
  const kind = h.kind || "mf";
  if (kind === "mf") {
    const f = fundOf(h.fund);
    const eq = f.equity, debt = 1 - eq;
    return { kind, product: KIND.mf, name: f.name, amc: f.amc, category: f.category, risk: f.risk, ter: f.ter, cagr3: f.cagr3,
      njScheme: !!f.nj, assetClass: f.type === "hybrid" ? "Hybrid" : f.type === "debt" ? "Debt" : "Equity",
      underlying: { equity: eq, debt: f.category === "Overnight" || f.category === "Liquid" ? 0 : debt, cash: f.category === "Overnight" || f.category === "Liquid" ? 1 : 0, gold: 0 } };
  }
  const assetClass = { stock: "Equity", ipo: "Equity", bond: "Debt", fd: "Debt", gold: "Gold" }[kind];
  const u = { equity: 0, debt: 0, cash: 0, gold: 0 };
  u[assetClass === "Equity" ? "equity" : assetClass === "Gold" ? "gold" : "debt"] = 1;
  return { kind, product: KIND[kind], name: h.name, amc: h.issuer || "", category: KIND[kind], rating: h.rating, rate: h.rate, maturityYears: h.maturity,
    njScheme: false, assetClass, underlying: u };
}

function build(c) {
  const holdings = c.holdings.map((h, i) => {
    const d = describe(h);
    const status = h.sip ? ((c.sipStatus || {})[h.fund] || "active") : null;
    return { id: `${c.id}-H${i + 1}`, ...d, invested: h.invested, value: h.value, gain: h.value - h.invested,
      gainPct: round((h.value - h.invested) / h.invested * 100), years: h.years, source: h.source,
      heldVia: h.source === "nj" ? "NJ" : "Outside NJ (shared by client)", sharedOn: h.sharedOn || null, folio: h.folio || null,
      sip: h.sip ? { amount: h.sip, day: h.sipDay || 5, status, startedOn: addMonths(AS_OF, -12 * Math.max(1, Math.round(h.years))), nextDue: status === "active" ? nextDue(h.sipDay || 5) : null } : null,
      fund: h.fund || null };
  });
  const sipTotal = holdings.filter(h => h.sip && h.sip.status === "active").reduce((s, h) => s + h.sip.amount, 0);
  const input = { id: c.id, name: c.name, age: c.age, city: c.city, goal: c.goal, sip: sipTotal, holdings: c.holdings.map(h => pick(h, ENGINE_KEYS)) };
  const a = E.analyse(structuredClone(input), CFG);
  const rules = R.evaluate(a, CFG);
  // Each fund's 3-year return against its benchmark (from the performance check),
  // so the copilot and charts can tell which holdings are doing badly.
  const perf = ((a.checks.find(k => k.key === "performance") || {}).data || {});
  const perfRows = Array.isArray(perf) ? perf : perf.funds || perf.rows || [];
  holdings.forEach(h => {
    const p = perfRows.find(r => r.fund === h.name);
    if (p && p.benchmarkCagr3 != null) Object.assign(h, { benchmark: p.benchmark, benchmarkCagr3: p.benchmarkCagr3, vsBenchmark: p.gap, verdict: p.verdict });
  });

  // Underlying asset classes (look-through) and product mix.
  const total = holdings.reduce((s, h) => s + h.value, 0);
  const under = { equity: 0, debt: 0, cash: 0, gold: 0 };
  holdings.forEach(h => Object.keys(under).forEach(k => { under[k] += h.value * h.underlying[k]; }));
  const byClass = {};
  holdings.forEach(h => { const k = h.assetClass; byClass[k] = byClass[k] || { assetClass: k, value: 0, count: 0, products: new Set() }; byClass[k].value += h.value; byClass[k].count++; byClass[k].products.add(h.kind === "mf" ? h.category : h.product); });
  const njValue = holdings.filter(h => h.source === "nj").reduce((s, h) => s + h.value, 0);

  // Transactions: last 3 months of SIPs (bounced ones marked), plus SWP.
  const tx = [];
  holdings.forEach(h => {
    if (!h.sip) return;
    for (let m = 0; m < 3; m++) {
      const date = addMonths(lastDue(h.sip.day), -m);
      const stopped = h.sip.status === "stopped";
      tx.push({ date, type: "SIP", scheme: h.name, amount: h.sip.amount, status: stopped ? (m < (c.bounced || 0) ? "bounced" : "processed") : "processed", via: h.source === "nj" ? "NJ" : "Outside NJ" });
    }
  });
  if (c.swp) for (let m = 0; m < 3; m++) tx.push({ date: addMonths("2026-12-01", -m), type: "SWP", scheme: "NJ Balanced Advantage Fund", amount: c.swp, status: "processed", via: "NJ" });
  tx.sort((x, y) => y.date.localeCompare(x.date));

  return {
    id: c.id, partner: c.partner, relationship: c.relationship, leadSource: c.leadSource || null,
    profile: { name: c.name, age: c.age, city: c.city, avatar: c.avatar, clientSince: c.since, panMasked: c.pan.slice(0, 2) + "XXXXX" + c.pan.slice(-3),
      riskProfile: c.risk, goal: c.goal, swpMonthly: c.swp || 0 },
    ewealthToken: c.ewealth || null,
    holdings,
    sips: holdings.filter(h => h.sip).map(h => ({ scheme: h.name, ...h.sip, via: h.heldVia })),
    transactions: tx,
    summary: {
      totalValue: total, invested: holdings.reduce((s, h) => s + h.invested, 0), njValue, outsideValue: total - njValue,
      njShare: round(njValue / total * 100), sipMonthly: sipTotal,
      underlying: Object.fromEntries(Object.entries(under).map(([k, v]) => [k, { value: Math.round(v), share: round(v / total * 100) }])),
      assetClasses: Object.values(byClass).sort((x, y) => y.value - x.value).map(b => ({ assetClass: b.assetClass, value: b.value, share: round(b.value / total * 100), holdings: b.count, products: [...b.products] })),
    },
    xray: {
      score: a.score, grade: a.grade, status: a.status,
      checks: a.checks.map(k => ({ key: k.key, title: k.title, severity: k.severity, fact: k.fact })),
      actions: a.actions,
      issues: rules.triggered.slice(0, 8).map(r => ({ id: r.id, category: r.category, severity: r.severity, title: r.title, finding: r.finding, action: r.action })),
      strengths: (rules.passed || []).slice(0, 3).map(r => r.title || r),
      goal: (a.checks.find(k => k.key === "goal") || {}).data || null,
      njSuggestions: a.njSuggestions.map(s => ({ replace: s.replace, with: s.withName, reason: s.reason, uplift: s.uplift })),
    },
    engineInput: input,
  };
}
function lastDue(day) { const d = new Date(AS_OF + "T00:00:00Z"); if (d.getUTCDate() < day) d.setUTCMonth(d.getUTCMonth() - 1); d.setUTCDate(day); return d.toISOString().slice(0, 10); }
function nextDue(day) { return addMonths(lastDue(day), 1); }

const out = {
  _note: "MOCK NJ DATA. Fictional clients, partners, folios and transactions for the WealthGenix demo. Not real NJ data. Rebuild with: node web/shared/scripts/build-nj-mock.mjs",
  asOf: AS_OF,
  partners: partners.map(p => ({ ...p })),
  clients: clients.map(build),
};
fs.writeFileSync(web("mock/nj-book.json"), JSON.stringify(out, null, 1) + "\n");
console.log("wrote web/shared/mock/nj-book.json:", out.clients.map(c => `${c.profile.name} ${c.xray.score}`).join(", "));
