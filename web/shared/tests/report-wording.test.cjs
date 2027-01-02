/* The report's built-in writer must match the numbers, in all three languages.
   node shared/tests/report-wording.test.cjs */
const fs = require("fs"), path = require("path"), vm = require("vm");
const web = path.join(__dirname, "..");
function load(lang) {
  const store = {};
  const w = { location: { search: "?lang=" + lang, hostname: "x" }, addEventListener() {}, dispatchEvent() {}, console, setTimeout, clearTimeout, URLSearchParams, AbortController,
    localStorage: { getItem: k => store[k] ?? null, setItem(k, v) { store[k] = v; } },
    document: { addEventListener() {}, documentElement: { setAttribute() {} }, body: {}, querySelector: () => null, querySelectorAll: () => [] }, NodeFilter: {} };
  w.window = w; vm.createContext(w);
  for (const f of ["config", "i18n-core", "i18n", "engine", "rulebook", "rules", "ai"]) vm.runInContext(fs.readFileSync(path.join(web, "js", f + ".js"), "utf8"), w, { filename: f });
  return w;
}
let bad = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : "  " + extra}`); if (!cond) bad++; };
const base = { name: "Asha Mehta", age: 32, city: "Surat", goal: { name: "Child's education", amount: 1000000, years: 8 }, sip: 20000, taxSlab: 30, taxRegime: "new", used80C: 0 };
const mf = (fund, value) => ({ kind: "mf", fund, invested: value * .8, value, years: 3 });
for (const lang of ["en", "hi", "gu"]) {
  const w = load(lang);
  const set = (id, v) => { w.XRAY_CONFIG.funds.find(f => f.id === id).cagr3 = v; };
  const run = holdings => { const a = w.XRayEngine.analyse({ ...base, holdings }, w.XRAY_CONFIG); return { a, r: w.I18N.writer(a, lang) }; };
  const good = { en: /pulling its weight|doing well/, hi: /अच्छा कर रहा|अच्छा चल रहा/, gu: /સારું કરે છે|સારું ચાલે/ }[lang];

  let { a, r } = run([mf("nj-flexi", 100000), mf("zenith-value", 300000)]);
  ok(`${lang}: a strong NJ fund is praised`, a.status === "mixed" && good.test(r.headline + r.summary), r.headline);
  set("nj-flexi", 5.6);
  ({ a, r } = run([mf("nj-flexi", 100000), mf("zenith-value", 300000)]));
  ok(`${lang}: a trailing NJ fund is not praised`, a.njUnderperformers.length === 1 && !good.test(r.headline + r.summary), r.headline + r.summary);
  set("nj-flexi", 17.6);

  w.XRAY_CONFIG.funds.push({ id: "t-ok", name: "Test Fund", amc: "T", nj: false, category: "Flexi Cap", type: "equity", equity: .7, ter: .5, cagr1: 15, cagr3: 15, cagr5: 15, top: [] });
  ({ a, r } = run([mf("t-ok", 500000)]));
  ok(`${lang}: a clean portfolio has no "0 money leaks" and no "₹0"`, a.actions.length === 0 && !/\b0 (money|जगह|જગ્યા)|₹0/.test(r.headline + r.summary), r.headline + " " + r.summary);
  ok(`${lang}: there are always three actions`, r.actions.length === 3 && r.actions.every(x => x.title && x.why), JSON.stringify(r.actions));
  ({ a, r } = run([mf("zenith-value", 300000), mf("apex-blue", 200000), { kind: "fd", name: "SBI FD", rating: "Bank", rate: 6, maturity: 2, invested: 100000, value: 110000, years: 1 }]));
  ok(`${lang}: nothing undefined, null or NaN in the text`, !/undefined|null|NaN/.test(JSON.stringify(r)), JSON.stringify(r).match(/.{40}(undefined|null|NaN).{10}/)?.[0]);
  ok(`${lang}: no NJ scheme is pushed`, !/NJ (ELSS|Flexi|Balanced|Arbitrage|Overnight)/.test(JSON.stringify(r.actions)));

  // Odd but real input: a new fund, an unknown purchase cost, an empty goal.
  w.XRAY_CONFIG.funds.push({ id: "t-new", name: "New Fund", amc: "T", nj: false, category: "Flexi Cap", type: "equity", equity: .97, ter: 1, cagr1: null, cagr3: 0, cagr5: null, noRecord: true, top: [] });
  ({ a, r } = run([mf("t-new", 500000), { kind: "stock", name: "Infosys", invested: 200000, value: 200000, years: 1, costKnown: false }]));
  ok(`${lang}: sentences start with a capital letter`, !/\. [a-z]/.test(r.summary), r.summary);
  const rules = JSON.stringify(w.XRayRules.evaluate(a, w.XRAY_CONFIG).fired || w.XRayRules.evaluate(a, w.XRAY_CONFIG));
  ok(`${lang}: a holding with no track record is not called a laggard`, a.checks.find(c => c.key === "performance").metric === 0 && a.checks.find(c => c.key === "performance").penalty === 0 && !/only 0%|returned 0%/.test(rules));
  a = w.XRayEngine.analyse({ ...base, goal: { name: "", amount: 0, years: 0 }, sip: 0, holdings: [mf("zenith-value", 12345)] }, w.XRAY_CONFIG); r = w.I18N.writer(a, lang);
  ok(`${lang}: an empty goal still gives a real score`, a.score > 0 && !/undefined|null|NaN|Infinity/.test(JSON.stringify(r)), `score ${a.score}`);
}
process.exit(bad ? 1 : 0);
