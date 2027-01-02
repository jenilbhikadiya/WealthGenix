// The holdings table and the last-scan comparison (shared/js/holdings.js). Run: node shared/tests/holdings.test.cjs
const assert = require("assert");
globalThis.I18N = { t: s => s, f: k => k };
globalThis.XRayEngine = { fmt: n => String(n) };
const H = require("../js/holdings.js");
const a = {
  score: 60, totals: { value: 1000 },
  holdings: [
    { id: "f1", kind: "mf", name: "Fund A", category: "Large Cap", value: 500, invested: 400 },
    { id: "s1", kind: "stock", name: "=HDFC, \"Bank\"", category: "Direct equity", value: 300, invested: 300, costKnown: false },
    { id: "d1", kind: "fd", name: "SBI FD", value: 200, invested: 210 }],
  checks: [
    { key: "performance", title: "Performance", max: 25, penalty: 10, data: { funds: [{ id: "f1", cagr3: 9, verdict: "trailing" }] } },
    { key: "cost", title: "Cost", max: 20, penalty: 0, data: { rows: [{ fund: "Fund A", extraPerYear: 12 }] } },
    { key: "overlap", title: "Overlap", max: 15, penalty: 3, data: { pairs: [{ a: "Fund A", b: "Fund B" }] } },
    { key: "fixedIncome", title: "Fixed income", max: 10, penalty: 1, data: { rows: [{ name: "SBI FD", value: 200, rate: 6, real: -1 }] } },
    { key: "tax", title: "Tax scan", max: 0, penalty: 0, data: {} }],
};
const [fund, share, fd] = H.rows(a);
assert.deepStrictEqual([fund.share, fund.gain, fund.gainPct, fund.ret], [50, 100, 25, 9]);
assert.deepStrictEqual(fund.flags.map(x => x[0]), ["Behind benchmark", "Overlap", "High cost"]);
// A cost the statement does not show is never turned into a gain.
assert.deepStrictEqual([share.invested, share.gain, share.gainPct, share.ret], [null, null, null, null]);
assert.deepStrictEqual(share.flags, [["Large share", "bad"]]);
assert.deepStrictEqual([fd.gain, fd.ret, fd.flags[0][0]], [-10, 6, "Below inflation"]);
// CSV: a name that looks like a formula stays text, quotes and commas are kept, a loss stays a number.
const csv = H.csv([share, fd]);
assert.ok(csv.startsWith("\ufeff") && csv.includes('"\'=HDFC, ""Bank"""') && csv.includes(",-10,"));
// Two scans: what got better, what got worse; the tax scan (no score) is left out.
const now = JSON.parse(JSON.stringify(a));
now.score = 66; now.totals.value = 1200; now.checks[0].penalty = 2; now.checks[1].penalty = 2; now.checks[4].penalty = 9;
const c = H.compare(a, now);
assert.deepStrictEqual([c.diff, c.value, c.better, c.worse], [6, [1000, 1200], ["Performance"], ["Cost"]]);
// An empty or old scan does not break it.
assert.deepStrictEqual(H.rows({}), []);
console.log("holdings: all good");
