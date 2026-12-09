// Capture the leadership-facing elements (business lens panel on Riya's report, NJ funnel) as element shots.
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8080';
const OUT = path.resolve(__dirname, '../public/screens');
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 })).newPage();
  await p.goto(`${BASE}/?sample=riya&autorun=1&demo=1&fast=1&theme=dark`, { waitUntil: 'domcontentloaded' });
  await p.addStyleTag({ content: '#cursorGlow{display:none!important} #rSource,#aiPill,#chatModel{visibility:hidden!important}' });
  await p.waitForSelector('#scanOverlay', { state: 'hidden', timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(2500);
  const lens = p.locator('#bizLens');
  await lens.scrollIntoViewIfNeeded(); await p.waitForTimeout(1500);
  await lens.screenshot({ path: `${OUT}/bizlens.png` });
  const fn = p.locator('#funnel');
  await fn.scrollIntoViewIfNeeded(); await p.waitForTimeout(2500);
  await fn.screenshot({ path: `${OUT}/funnel.png` });
  const fornj = p.locator('#for-nj');
  await fornj.scrollIntoViewIfNeeded(); await p.waitForTimeout(2500);
  await fornj.screenshot({ path: `${OUT}/for-nj.png` });
  console.log(JSON.stringify(await Promise.all([lens, fn, fornj].map((l) => l.boundingBox()))));
  await b.close();
})();
