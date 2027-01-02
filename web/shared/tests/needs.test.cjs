// Family needs maths (shared/js/engine.js needPlan / needsSummary). Run: node shared/tests/needs.test.cjs
const assert = require("assert");
const E = require("../js/engine.js");
const T = "2026-12";
// Goal need: cost grows with inflation to the target date; projected = mapped value + SIP at the return.
let p = E.needPlan({ type: "education", cost: 2500000, date: "2034-12", inflation: 10, ret: 10 }, { value: 300000, sip: 15000 }, null, T);
assert.strictEqual(p.months, 96);
assert.strictEqual(p.target, Math.round(2500000 * Math.pow(1.1, 8)));
assert.ok(p.projected > 300000 * Math.pow(1.1, 8) && p.projected < p.target);
assert.strictEqual(p.status, "required");
// The extra SIP closes the gap.
const q = E.needPlan({ type: "education", cost: 2500000, date: "2034-12", inflation: 10, ret: 10 }, { value: 300000, sip: 15000 + p.extraSip }, null, T);
assert.strictEqual(q.status, "ontrack");
assert.strictEqual(q.gap, 0);
// So does the lump sum.
const r = E.needPlan({ type: "education", cost: 2500000, date: "2034-12", inflation: 10, ret: 10 }, { value: 300000 + p.lumpsum, sip: 15000 }, null, T);
assert.strictEqual(r.status, "ontrack");
// Own target wins over the estimate.
assert.strictEqual(E.needPlan({ type: "house", cost: 1, date: "2030-12", ownTarget: 5000000 }, {}, null, T).target, 5000000);
// Nothing mapped -> needs improvement; past date -> matured.
assert.strictEqual(E.needPlan({ type: "car", cost: 800000, date: "2029-12" }, {}, null, T).status, "improve");
assert.strictEqual(E.needPlan({ type: "car", cost: 800000, date: "2026-06" }, { value: 1 }, null, T).status, "matured");
// Retirement: zero real return -> yearly spend at retirement x years in retirement.
const ret = E.needPlan({ type: "retirement", age: 40, retireAge: 60, lifeExp: 80, monthlyExp: 50000, inflation: 6, kittyRet: 6 }, {}, null, T);
assert.strictEqual(ret.months, 240);
assert.ok(Math.abs(ret.target - 50000 * 12 * Math.pow(1.06, 20) * 20) < 2);
// Emergency fund: months of expenses, no growth.
const em = E.needPlan({ type: "emergency", monthlyExp: 40000, months: 6 }, { value: 100000 }, null, T);
assert.deepStrictEqual([em.target, em.gap, em.lumpsum, em.status], [240000, 140000, 140000, "required"]);
// Life cover gap = need - existing cover - mapped value.
const life = E.needPlan({ type: "life", monthlyExp: 50000, coverYears: 10, liabilities: 1000000, goalsAmt: 0, existing: 5000000 }, { value: 500000 }, null, T);
assert.deepStrictEqual([life.target, life.coverGap, life.status], [7000000, 1500000, "cover"]);
// Summary: life and matured needs are left out of the extra investment.
const s = E.needsSummary([{ plan: p, mappedValue: 300000 }, { plan: life, mappedValue: 500000 }], 1000000);
assert.deepStrictEqual([s.mapped, s.unmapped, s.mappedPct, s.extraSip, s.lumpsum], [800000, 200000, 80, p.extraSip, p.lumpsum]);
console.log("needs: all good");
