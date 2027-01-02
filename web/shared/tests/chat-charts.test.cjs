// Charts in the chat (js/chatcharts.js): request detection and chart building,
// for the General (scan), E-Wealth (NJ client) and Partner (whole book) chats.
//   node shared/tests/chat-charts.test.cjs        (no browser needed)
const assert = require("assert");
const path = require("path");
global.window = globalThis;
require(path.join(__dirname, "..", "js", "config.js"));
const E = require(path.join(__dirname, "..", "js", "engine.js"));
const C = require(path.join(__dirname, "..", "js", "chatcharts.js"));
const book = require(path.join(__dirname, "..", "mock", "nj-book.json"));

const CFG = window.XRAY_CONFIG;
const scan = E.analyse(CFG.samples.find(s => s.id === "riya"), CFG);
const client = book.clients.find(c => c.id === "C2001");
const cards = book.clients.filter(c => c.partner === "P1001").map(c => ({ name: c.profile.name, totalValue: c.summary.totalValue, score: c.xray.score,
  njValue: c.summary.njValue, outsideValue: c.summary.outsideValue, sipMonthly: c.summary.sipMonthly, alerts: ["sip_stopped"] }));
const now = new Date("2026-12-15T12:00:00");
const down = async () => { throw new Error("AMFI unreachable"); };
const idx = { asOf: "2026-12-12", indices: { nifty50: { points: Array.from({ length: 300 }, (_, i) => [new Date(now - (300 - i) * 7 * 864e5).toISOString().slice(0, 10), 100 + i]) } } };
const ctx = { general: { lang: "en", now, mode: "general", analysis: scan, fetchJSON: down, growth: down },
  noscan: { lang: "en", now, mode: "general", fetchJSON: down, growth: down },
  ewealth: { lang: "en", now, mode: "ewealth", client, fetchJSON: down, growth: down },
  book: { lang: "en", now, mode: "partner", book: { clients: cards }, fetchJSON: down, growth: down },
  live: { lang: "en", now, mode: "general", analysis: scan, growth: async () => idx,
    fetchJSON: async () => ({ state: "ready", period: 3, total: 1500, asOf: "2026-12-12", list: [{ name: "Alpha Midcap Fund", category: "Mid Cap", ret: 24.1 }, { name: "Beta Flexi Cap Fund", category: "Flexi Cap", ret: 19.5 }] }) } };

let failed = 0, n = 0;
function check(name, fn) { n++; try { fn(); console.log("ok  ", name); } catch (e) { failed++; console.log("FAIL", name, "\n     ", e.message); } }
async function run(q, c, opts = {}) { const r = C.detect(q, { now, ...opts }); assert.ok(r, "not detected as a chart: " + q); return C.answer(r, ctx[c]); }

(async () => {
  // ---- detection
  const D = (q, o) => C.detect(q, { now, ...o });
  check("bar graph of profit each year with a range", () => { const r = D("bar graph of my profit each year 2020-2026"); assert.deepStrictEqual([r.metric, r.sub, r.type, r.range.from, r.range.to], ["yearly", "profit", "bar", 2020, 2026]); });
  check("pie of asset classes", () => assert.deepStrictEqual([D("pie chart of my asset classes").metric, D("pie chart of my asset classes").type], ["allocation", "pie"]));
  check("unsupported types are named", () => { assert.strictEqual(D("radar chart of my funds").unsupported.name, "radar"); assert.strictEqual(D("candlestick chart of my portfolio").unsupported.closest, "line"); });
  check("not chart requests", () => ["what is a pie chart?", "explain how to read a candlestick chart", "should I buy a plot of land or invest in MF?", "how do I become a chartered accountant", "What is a SIP?", "Review my portfolio"].forEach(q => assert.strictEqual(D(q), null, q)));
  check("Hindi and Gujarati requests", () => { assert.strictEqual(D("मेरे हर साल के मुनाफ़े का बार ग्राफ").sub, "profit"); assert.strictEqual(D("મારા પોર્ટફોલિયોનો પાઇ ચાર્ટ").type, "pie"); });
  check("general charts", () => { assert.strictEqual(D("chart of top 10 funds by 3 year return").metric, "top"); assert.strictEqual(D("graph of 10000 sip for 20 years at 12%").metric, "projection"); assert.strictEqual(D("nifty 50 chart for last 3 years").metric, "index"); });
  check("data we don't have", () => ["chart of reliance share price", "inflation graph", "graph of my expenses"].forEach(q => assert.strictEqual(D(q).metric, "unknown", q)));
  check("expense ratio is cost, not spending", () => assert.strictEqual(D("chart of my expense ratio").metric, "cost"));
  check("restyle the last chart", () => { const r = D("make it a pie chart", { last: { metric: "holdings", q: "x" } }); assert.ok(r.restyle); assert.strictEqual(r.metric, "holdings"); });
  check("projection amounts", () => { const p = C.parseProjection("sip of 1.5 lakh a month for 10 years at 11%"); assert.deepStrictEqual([p.amount, p.years, p.rate, p.mode], [150000, 10, 11, "sip"]); });

  // ---- answers
  let a = await run("bar graph of my profit each year 2020-2026", "general");
  check("yearly profit: bar, years from the first holding, estimate note", () => {
    assert.strictEqual(a.charts[0].type, "bar"); assert.strictEqual(a.charts[0].labels[0], "2023"); assert.ok(/2026\*$/.test(a.charts[0].labels.at(-1)));
    assert.ok(a.notes.some(x => /starts in 2023/.test(x))); assert.ok(a.notes.some(x => /^Estimated/.test(x)));
  });
  check("yearly values land on today's value", () => {
    const Y = C.yearly(C.fromScan(scan).holdings, now, {});
    assert.ok(Math.abs(Y.rows.at(-1).value - scan.totals.value) < 2, Y.rows.at(-1).value + " vs " + scan.totals.value);
    assert.ok(Math.abs(Y.rows.at(-1).invested - scan.totals.invested) < 2);
  });
  a = await run("pie chart of my yearly profit", "general");
  check("pie of a time series -> bar with the reason", () => { assert.strictEqual(a.charts[0].type, "bar"); assert.ok(/doesn't suit this data, because it shows change over time/.test(a.text)); });
  a = await run("radar chart of my funds", "general");
  check("unsupported type -> closest, polite", () => { assert.ok(/^Sorry, I can't draw a radar chart here yet\. Here's the same data as a horizontal bar chart instead\./.test(a.text)); assert.strictEqual(a.charts[0].type, "hbar"); });
  a = await run("pie chart of my returns", "general");
  check("pie of returns -> bar (not parts of a total)", () => { assert.strictEqual(a.charts[0].type, "hbar"); assert.ok(/don't add up to a total/.test(a.text)); });
  a = await run("pie chart of my asset allocation", "general");
  check("allocation pie sums to the portfolio", () => { assert.strictEqual(a.charts[0].type, "pie"); assert.ok(Math.abs(a.charts[0].series[0].values.reduce((x, y) => x + y, 0) - scan.totals.value) < 5); });
  a = await run("show my portfolio as a chart", "general");
  check("no metric -> overview (allocation + holdings)", () => assert.deepStrictEqual(a.charts.map(c => c.type), ["pie", "hbar"]));
  a = await run("chart of my SIPs", "general");
  check("scan has no per-fund SIPs -> message + menu", () => { assert.strictEqual(a.charts.length, 0); assert.ok(/no per-fund SIP/.test(a.text)); assert.ok(a.menu.length); });
  a = await run("pie chart of my asset classes", "noscan");
  check("no scan -> ask to scan", () => { assert.strictEqual(a.action, "scan"); assert.ok(/Scan your portfolio first/.test(a.text)); });
  a = await run("chart of top 10 funds by 3 year return", "general");
  check("AMFI down -> honest message, no chart", () => { assert.strictEqual(a.charts.length, 0); assert.strictEqual(a.failed, "live"); assert.ok(/won't guess/.test(a.text)); });
  a = await run("nifty 50 chart for last 3 years", "general");
  check("index with AMFI down -> message", () => assert.strictEqual(a.failed, "live"));
  a = await run("chart of top 10 funds by 3 year return", "live");
  check("top funds from AMFI data", () => { assert.strictEqual(a.charts[0].labels[0], "Alpha Midcap Fund"); assert.ok(a.notes.some(x => /AMFI NAVs as of/.test(x))); });
  a = await run("nifty 50 chart for last 3 years", "live");
  check("index line rebased to 100", () => { assert.strictEqual(a.charts[0].type, "line"); assert.strictEqual(a.charts[0].series[0].values[0], 100); });
  a = await run("chart of reliance share price", "general");
  check("unknown data -> no chart, what I can draw", () => { assert.strictEqual(a.charts.length, 0); assert.ok(/don't have share price data/.test(a.text)); assert.ok(a.menu.length); });
  a = await run("graph of 10000 sip for 20 years at 12%", "noscan");
  check("SIP projection", () => { const v = a.charts[0].series[0].values; assert.strictEqual(v.length, 20); assert.ok(v[19] > 9.9e6 && v[19] < 1.0e7, v[19]); assert.ok(a.notes.some(x => /not a promise/.test(x))); });
  a = await run("chart of my SIPs", "ewealth");
  check("E-Wealth SIPs from NJ records", () => { assert.strictEqual(a.charts[0].type, "hbar"); assert.ok(a.notes.includes("Source: NJ records (mock data).")); });
  a = await run("bar graph of my profit each year", "ewealth");
  check("E-Wealth yearly profit", () => assert.strictEqual(a.charts[0].type, "bar"));
  a = await run("graph my returns vs benchmark", "ewealth");
  check("NJ records carry each fund's benchmark -> fund vs benchmark", () => { assert.strictEqual(a.charts[0].series.length, 2); assert.ok(/Benchmark/.test(a.charts[0].series[1].name)); });
  // jenil 2026-12-16: "show bar graph for riyas bad performance scheme" charted every fund, titled "Your yearly return".
  const riya = book.clients.find(c => c.profile.name.startsWith("Riya"));
  const pctx = { lang: "en", now, mode: "partner", client: riya, fetchJSON: down, growth: down };
  const P = (q) => C.answer(C.detect(q, { now, who: "Riya" }), pctx);
  a = await P("show bar graph for riyas bad performance scheme pls");
  check("bad performance -> only funds trailing their benchmark, worst first", () => {
    assert.deepStrictEqual(a.charts[0].labels, ["Zenith Value Fund", "Summit Top 100 Fund", "Horizon Large Cap Fund"]);
    assert.strictEqual(a.charts[0].series.length, 2);
    assert.ok(/3 of 5/.test(a.text) && /Zenith Value Fund/.test(a.text), a.text);
  });
  check("partner chart is about the client, not 'your'", () => { assert.ok(/^Riya's funds trailing/.test(a.charts[0].title), a.charts[0].title); assert.ok(!/Your/.test(a.charts[0].title)); });
  a = await P("chart her worst 2 funds");
  check("worst N", () => { assert.strictEqual(a.charts[0].labels.length, 2); assert.ok(/3 of 5/.test(a.text)); });
  a = await P("chart of Riya's best performing funds");
  check("her best funds stay on her portfolio (not the market top list)", () => assert.deepStrictEqual(a.charts[0].labels, ["Pinnacle Small Cap Fund"]));
  a = await P("show Riya's returns as a chart");
  check("plain returns: every fund, client's name in the title", () => { assert.strictEqual(a.charts[0].labels.length, 5); assert.ok(/^Riya's yearly return/.test(a.charts[0].title)); });
  a = await run("chart of my worst performing funds", "general");
  check("scan: worst funds against the benchmark", () => { assert.ok(a.charts[0].labels.length >= 1 && a.charts[0].labels.length < scan.holdings.length, a.charts[0].labels.join()); assert.ok(/^Funds trailing/.test(a.charts[0].title), a.charts[0].title); });
  check("general top list still the market", () => assert.strictEqual(C.detect("chart of top 10 funds by 3 year return", { now }).metric, "top"));
  a = await run("show my book as a chart", "book", { book: true });
  check("partner book overview", () => assert.strictEqual(a.charts.length, 2));
  a = await run("bar graph of my profit each year", "book", { book: true });
  check("book: one-client chart -> pick a client", () => { assert.strictEqual(a.charts.length, 0); assert.ok(/Pick a client/.test(a.text)); });
  a = await run("pie of money with NJ vs outside", "book", { book: true });
  check("book NJ vs outside", () => assert.strictEqual(a.charts[0].type, "pie"));
  a = await C.answer(C.detect("मेरे हर साल के मुनाफ़े का पाई चार्ट", { now }), { ...ctx.general, lang: "hi" });
  check("Hindi reply", () => { assert.ok(/पाई चार्ट इस डेटा के लिए ठीक नहीं है/.test(a.text)); assert.strictEqual(a.charts[0].title, "हर साल का मुनाफ़ा"); });
  a = await C.answer(C.detect("radar chart of my funds", { now }), { ...ctx.general, lang: "gu" });
  check("Gujarati reply", () => assert.ok(/^માફ કરશો/.test(a.text)));
  check("history text carries the chart's numbers", () => assert.ok(/\[Chart: .+ — .+: ₹/.test(C.historyText(a))));

  console.log(`\n${n - failed}/${n} passed`);
  process.exit(failed ? 1 : 0);
})();
