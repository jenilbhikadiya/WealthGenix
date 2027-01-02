// Chat answer formatting (js/md.js) in a real browser.
//   node shared/tests/md-render.test.cjs      (needs Playwright's Chromium)
const assert = require("assert");
const path = require("path");
const { chromium } = require("playwright");

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.setContent("<div id=x></div>");
  await p.addScriptTag({ path: path.join(__dirname, "..", "js", "md.js") });
  const html = s => p.evaluate(s => { const d = document.getElementById("x"); XRayMarkdown.render(d, s); return d.innerHTML; }, s);
  const cases = [
    // A small model's run-on list is split back into a list.
    ["Top funds by AUM: 1. Alpha Fund 2. Beta Fund 3. Gamma Fund",
      '<p>Top funds by AUM:</p><ol class="md-list" start="1"><li value="1">Alpha Fund</li><li value="2">Beta Fund</li><li value="3">Gamma Fund</li></ol>'],
    ["Options: • FDs • Bonds • Debt funds", '<p>Options:</p><ul class="md-list"><li>FDs</li><li>Bonds</li><li>Debt funds</li></ul>'],
    // Numbers in a sentence are not a list.
    ["Costs are 1.2% vs 0.5% and NAV 10.5 in 2 years.", "<p>Costs are 1.2% vs 0.5% and NAV 10.5 in 2 years.</p>"],
    // The model's text is never HTML; only https links become links.
    ["<img src=x onerror=alert(1)> **<b>hi</b>** [x](javascript:alert(1))",
      "<p>&lt;img src=x onerror=alert(1)&gt; <strong>&lt;b&gt;hi&lt;/b&gt;</strong> [x](javascript:alert(1))</p>"],
    // A half-streamed table already shows as a table.
    ["| # | Scheme |\n|---|---|\n| 1 | Alp",
      '<div class="md-table-wrap"><table class="md-table"><thead><tr><th>#</th><th>Scheme</th></tr></thead><tbody><tr><td class="num">1</td><td>Alp</td></tr></tbody></table></div>'],
    ["### Steps\n- one\n- two\n\nSources (web, 14 Dec 2026): https://www.amfiindia.com/x",
      '<div class="md-h">Steps</div><ul class="md-list"><li>one</li><li>two</li></ul><p>Sources (web, 14 Dec 2026): <a class="src-link" href="https://www.amfiindia.com/x" target="_blank" rel="noopener noreferrer" title="https://www.amfiindia.com/x">amfiindia.com</a></p>'],
  ];
  let failed = 0;
  for (const [src, want] of cases) {
    const got = await html(src);
    try { assert.strictEqual(got, want); console.log("ok  ", JSON.stringify(src).slice(0, 60)); }
    catch (e) { failed++; console.log("FAIL", JSON.stringify(src), "\n  got ", got, "\n  want", want); }
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})();
