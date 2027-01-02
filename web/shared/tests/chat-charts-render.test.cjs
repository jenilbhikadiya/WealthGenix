// Drawing chat charts (js/chatcharts.js render) in a real browser: every type
// draws, values are escaped, the numbers table is there.
//   node shared/tests/chat-charts-render.test.cjs      (needs Playwright's Chromium)
const assert = require("assert");
const path = require("path");
const { chromium } = require("playwright");

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent("<div class='msg bot' id=x style='width:520px'></div>");
  await p.addScriptTag({ path: path.join(__dirname, "..", "js", "chatcharts.js") });
  const draw = spec => p.evaluate(spec => { const d = document.getElementById("x"); d.innerHTML = ""; XRayCharts.render(d, { charts: [spec], notes: ["Source: test."] }); return {
    svg: d.querySelectorAll("svg").length, rects: d.querySelectorAll("rect.cc-bar").length, paths: d.querySelectorAll("path.cc-slice, path.cc-line").length,
    rows: d.querySelectorAll(".cc-hrow").length, table: d.querySelectorAll(".cc-data tbody tr").length, html: d.innerHTML, w: (d.querySelector("svg") || {}).clientWidth || 0 }; }, spec);
  const base = { title: "T <b>x</b>", unit: "inr", labels: ["2023", "2024", "2025"], series: [{ name: "Profit", values: [1000, -500, 2500] }] };
  let failed = 0;
  const check = async (name, fn) => { try { await fn(); console.log("ok  ", name); } catch (e) { failed++; console.log("FAIL", name, e.message); } };
  await check("bar with a loss", async () => { const r = await draw({ ...base, type: "bar" }); assert.strictEqual(r.rects, 3); assert.ok(r.w > 400, "svg width " + r.w); assert.ok(r.html.includes("var(--c-bad)")); });
  await check("line + area", async () => { for (const t of ["line", "area"]) { const r = await draw({ ...base, type: t, series: [base.series[0], { name: "Invested", values: [1, 2, 3], muted: true }] }); assert.strictEqual(r.paths, 2); } });
  await check("pie and donut", async () => { for (const t of ["pie", "donut"]) { const r = await draw({ ...base, type: t, series: [{ name: "v", values: [3, 2, 1] }] }); assert.strictEqual(r.paths, 3); } });
  await check("horizontal bars", async () => { const r = await draw({ ...base, type: "hbar" }); assert.strictEqual(r.rows, 3); });
  await check("one-slice pie", async () => { const r = await draw({ ...base, type: "pie", labels: ["Equity"], series: [{ name: "v", values: [10] }] }); assert.strictEqual(r.svg, 1); });
  await check("numbers table and escaping", async () => { const r = await draw({ ...base, type: "bar" }); assert.strictEqual(r.table, 3); assert.ok(!r.html.includes("<b>x</b>")); });
  await b.close();
  process.exit(failed ? 1 : 0);
})();
