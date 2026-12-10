// Copies the single sources of truth from the web app into the backend:
//   - web/js/config.js            -> src/main/resources/xray-config.json
//   - web/js/i18n.js (DICT, TPL)   -> src/main/resources/i18n/phrases.json (also used by mobile/)
//   - web/js/engine.js results     -> src/test/resources/parity/<sample>.json (engine parity fixtures)
//   - web/agent/agent.md           -> src/main/resources/agent/agent.md
//   - web/js/rulebook.js           -> src/main/resources/rulebook.json (+ expected rule results in the parity fixtures)
// Run from the repo root:  node backend/scripts/sync-from-web.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const web = p => path.join(root, "web", p);
const out = p => { const f = path.join(root, p); fs.mkdirSync(path.dirname(f), { recursive: true }); return f; };

const ctx = { console, location: { search: "", protocol: "http:" }, URLSearchParams, localStorage: { getItem() { return null; }, setItem() {} },
  document: { addEventListener() {}, documentElement: { setAttribute() {} } }, CustomEvent: class {}, dispatchEvent() {} };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
for (const f of ["js/config.js", "js/engine.js", "js/rulebook.js", "js/rules.js", "js/i18n-core.js", "js/i18n.js"]) vm.runInContext(fs.readFileSync(web(f), "utf8"), ctx, { filename: f });

const CFG = ctx.XRAY_CONFIG;
fs.writeFileSync(out("backend/src/main/resources/xray-config.json"), JSON.stringify(CFG, null, 2) + "\n");

// Phrase book: { dict: { english: [hindi, gujarati] }, tpl: { key: [en, hi, gu] } }
const I = ctx.I18N;
const phrases = { dict: I.DICT, tpl: I.TPL };
fs.writeFileSync(out("backend/src/main/resources/i18n/phrases.json"), JSON.stringify(phrases, null, 1) + "\n");
fs.writeFileSync(out("mobile/assets/i18n/phrases.json"), JSON.stringify(phrases) + "\n");

// Engine parity fixtures: the Java engine must produce the same analysis.
const clone = o => JSON.parse(JSON.stringify(o));
const cases = {};
for (const s of CFG.samples) cases[s.id] = clone(s);
cases["riya-old-regime"] = { ...clone(CFG.samples[0]), taxRegime: "old", used80C: 50000, taxSlab: 20 };
cases["manual-mixed"] = { id: "manual", name: "Test Investor", age: 40, city: "Pune", goal: { name: "My goal", amount: 2000000, years: 10 }, sip: 10000, taxSlab: 30, taxRegime: "new",
  holdings: [{ fund: "apex-blue", invested: 300000, value: 360000, years: 3 }, { kind: "fd", name: "SBI FD", rating: "Bank", rate: 6.5, maturity: 2, invested: 300000, value: 320000, years: 1 },
    { fund: "zenith-value", invested: 200000, value: 212000, years: 3 }, { fund: "nj-flexi", invested: 150000, value: 215000, years: 3 }, { kind: "stock", name: "Infosys", invested: 100000, value: 90000, years: 0.5 }] };
// Exercises many rulebook rules at once (small caps, themes, IPOs, unrated FD, physical gold, no SIP, near goal).
cases["rules-stress"] = { id: "stress", name: "Stress Test", age: 62, city: "Surat", goal: { name: "Retirement", amount: 9000000, years: 2 }, sip: 0, taxSlab: 30, taxRegime: "old", used80C: 0,
  holdings: [{ fund: "pinnacle-small", invested: 400000, value: 520000, years: 3 }, { fund: "atlas-infra", invested: 300000, value: 290000, years: 3 },
    { fund: "orbit-n50", invested: 200000, value: 260000, years: 3 }, { fund: "crest-elss", invested: 100000, value: 112000, years: 3 },
    { fund: "nj-elss", invested: 100000, value: 150000, years: 3 }, { fund: "vertex-mid", invested: 200000, value: 330000, years: 3 },
    { kind: "stock", name: "Infosys", invested: 400000, value: 900000, years: 4 }, { kind: "stock", name: "Yes Bank", invested: 100000, value: 70000, years: 2 },
    { kind: "ipo", name: "Alpha IPO", invested: 100000, value: 80000, years: 1 }, { kind: "ipo", name: "Beta IPO", invested: 100000, value: 140000, years: 1 },
    { kind: "ipo", name: "Gamma IPO", invested: 100000, value: 90000, years: 0.5 },
    { kind: "fd", name: "Quick Finance FD", issuer: "Quick Finance", rating: "Unrated", rate: 11, maturity: 5, invested: 200000, value: 210000, years: 1 },
    { kind: "gold", name: "Gold coins", invested: 500000, value: 700000, years: 4 }] };
for (const [id, input] of Object.entries(cases)) {
  const a = ctx.XRayEngine.analyse(clone(input), CFG);
  const rules = ctx.XRayRules.evaluate(a, CFG);
  fs.writeFileSync(out(`backend/src/test/resources/parity/${id}.json`), JSON.stringify({ input, analysis: a, rules }, null, 1) + "\n");
}
fs.copyFileSync(web("agent/agent.md"), out("backend/src/main/resources/agent/agent.md"));
fs.writeFileSync(out("backend/src/main/resources/rulebook.json"), JSON.stringify(ctx.XRAY_RULEBOOK, null, 1) + "\n");
console.log("synced config, phrases, %d parity fixtures, agent.md, rulebook (%d rules)", Object.keys(cases).length, ctx.XRAY_RULEBOOK.rules.length);
