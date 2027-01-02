/* The rulebook in Hindi and Gujarati: complete, same numbers, nothing unfilled.
   node shared/tests/rulebook-i18n.test.cjs */
const fs = require("fs"), path = require("path"), vm = require("vm");
const w = { location: { search: "", hostname: "x" }, addEventListener() {}, dispatchEvent() {}, console, URLSearchParams, localStorage: { getItem: () => null, setItem() {} },
  document: { addEventListener() {}, documentElement: { setAttribute() {} }, body: {} }, NodeFilter: {} };
w.window = w; vm.createContext(w);
for (const f of ["config", "i18n-core", "i18n", "engine", "rulebook", "rulebook-hi", "rulebook-gu", "rules"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", f + ".js"), "utf8"), w, { filename: f });
let bad = 0;
const ok = (name, list) => { console.log(`${list.length ? "FAIL" : "ok  "} ${name}${list.length ? "  " + list.slice(0, 5).join(" | ") : ""}`); if (list.length) bad++; };
const KEYS = ["title", "finding", "meaning", "action"], R = w.XRAY_RULEBOOK.rules, clone = x => JSON.parse(JSON.stringify(x));
const holes = s => (s.match(/\{[^}]+\}/g) || []).sort().join(), nums = s => (s.replace(/\{[^}]+\}/g, "").match(/\d+(\.\d+)?/g) || []).sort().join();
const WRONG = { hi: /[\u0A80-\u0AFF]/, gu: /[\u0900-\u0963\u0966-\u097F]/ }, OWN = { hi: /[\u0900-\u097F]/, gu: /[\u0A80-\u0AFF]/ };

// Input that fires many rules: overlaps, an old FD, a low-rated bond, a lone stock, IPOs, gold.
const ids = w.XRAY_CONFIG.funds.map(f => f.id);
const goal = (name, years) => ({ name, amount: 9000000, years });
const mf = (fund, k = .8) => ({ kind: "mf", fund, invested: 100000 * k, value: 100000, years: 2 });
const scans = [
  { name: "Asha Mehta", age: 62, goal: goal("Retirement", 1), sip: 0, taxSlab: 30, taxRegime: "old", used80C: 0, holdings: ids.map(i => mf(i)) },
  { name: "Asha Mehta", age: 25, goal: goal("Child's education", 15), sip: 5000, taxSlab: 30, taxRegime: "new", holdings: [
    { kind: "fd", name: "SBI FD", issuer: "SBI", rating: "Bank", rate: 6, maturity: 20, invested: 800000, value: 900000, years: 1 }, { kind: "bond", name: "XYZ Bond", rating: "BBB", rate: 11, maturity: 3, invested: 300000, value: 300000, years: 1 },
    { kind: "fd", name: "ABC Finance FD", rating: "Unrated", rate: 9, maturity: 3, invested: 200000, value: 210000, years: 1 }, { kind: "stock", name: "Infosys", invested: 900000, value: 500000, years: 2 },
    { kind: "ipo", name: "New IPO", invested: 50000, value: 30000, years: .5 }, { kind: "gold", name: "Physical gold", invested: 300000, value: 500000, years: 3 }, mf(ids[0], 1.4), mf(ids[1])] },
  { name: "Asha Mehta", age: 30, goal: goal("", 0), sip: 20000, taxSlab: 0, taxRegime: "new", holdings: [mf(ids[2]), mf(ids[3])] },
].map(x => { const a = w.XRayEngine.analyse(x, w.XRAY_CONFIG); return w.XRayRules.evaluate(a, w.XRAY_CONFIG); });
const fired = scans.flatMap(s => s.triggered);
console.log(`     ${new Set(fired.map(x => x.id)).size} different rules fired in the sample scans`);
ok("the scans fire enough rules to mean something", new Set(fired.map(x => x.id)).size > 50 ? [] : ["too few"]);

for (const lang of ["hi", "gu"]) {
  const D = w.XRAY_RULEBOOK_I18N[lang], each = fn => R.flatMap(r => KEYS.filter((k, i) => D[r.id] && fn(r[k], D[r.id][i])).map(k => r.id + " " + k));
  ok(`${lang}: every rule is there, and no extra one`, [...R.filter(r => !D[r.id] || D[r.id].length !== 4).map(r => r.id), ...Object.keys(D).filter(id => !R.some(r => r.id === id))]);
  ok(`${lang}: same placeholders as the English`, each((e, x) => holes(e) !== holes(x)));
  ok(`${lang}: same numbers as the English`, each((e, x) => nums(e) !== nums(x)));
  ok(`${lang}: the right script, and really translated`, each((e, x) => WRONG[lang].test(x) || !OWN[lang].test(x)));
  // The values kept with a scan survive saving (JSON) and fill every sentence.
  const t = s => s, out = fired.map(x => ({ x, y: w.XRayRules.localise(clone(x), lang, t) }));
  ok(`${lang}: nothing unfilled, undefined, null or NaN`, out.filter(o => KEYS.some(k => /[{}]|undefined|null|NaN/.test(o.y[k]))).map(o => o.x.id));
  ok(`${lang}: a fired rule is in the language`, out.filter(o => KEYS.some(k => !OWN[lang].test(o.y[k]))).map(o => o.x.id));
  ok(`${lang}: the finding keeps every figure of the English one`, out.filter(o => nums(o.x.finding) !== nums(o.y.finding)).map(o => `${o.x.id}: ${o.x.finding} => ${o.y.finding}`));
  // A scan saved before the values were kept still reads as a whole sentence.
  ok(`${lang}: an old saved scan falls back to English`, fired.map(x => { const y = clone(x); delete y.vars; return [y, w.XRayRules.localise(y, lang, t)]; }).filter(([, y]) => KEYS.some(k => /[{}]/.test(y[k]))).map(([x]) => x.id));
}
ok("English stays as it was", fired.filter(x => w.XRayRules.localise(x, "en", s => s).finding !== x.finding).map(x => x.id));
ok("the values are not sent to the model", /"vars"/.test(JSON.stringify(w.XRayRules.forModel(scans[0]))) ? ["vars in forModel"] : []);
process.exit(bad ? 1 : 0);
