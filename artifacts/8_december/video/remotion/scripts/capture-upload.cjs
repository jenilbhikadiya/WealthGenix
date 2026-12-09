// Capture the upload check: a rejected document (AI explains what to upload) and a mixed .zip.
// Site: cd web && PORT=8082 python3 server.py
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8082';
const SAMPLES = process.env.SAMPLES || path.resolve(__dirname, '../../../../../web/samples');
const OUT = path.resolve(__dirname, '../public/screens2');
const HIDE = 'html,body{scroll-behavior:auto!important} #cursorGlow{display:none!important} #rSource,#aiPill,#chatModel{visibility:hidden!important} .nav{display:none!important}';
const info = {};
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  for (const [file, name] of [['not-a-statement.pdf', 'upload-rejected'], ['statements-mixed.zip', 'upload-zip']]) {
    await page.goto(`${BASE}/?demo=1&theme=dark`, { waitUntil: 'domcontentloaded' });
    await page.addStyleTag({ content: HIDE });
    await page.waitForTimeout(1500);
    await page.evaluate(() => document.querySelector('#scan').scrollIntoView({ block: 'start' }));
    await page.click('.tab[data-tab="cas"]');
    await page.setInputFiles('#casFile', path.join(SAMPLES, file));
    await page.fill('#casPass', 'ABCDE1234F');
    await page.click('#casRead');
    await page.waitForSelector('.doc-help', { timeout: 20000 });
    await page.waitForTimeout(1500);
    const el = page.locator('#casDrop').locator('xpath=..');
    await el.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    const b = await el.boundingBox();
    // full-page screenshot clipped to the CAS panel (it can be taller than the viewport)
    await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true, clip: { x: b.x, y: b.y + (await page.evaluate(() => scrollY)), width: b.width, height: b.height } });
    info[name] = { w: b.width, h: b.height, text: await el.innerText() };
    console.log(name, b.width, b.height);
  }
  fs.writeFileSync(`${OUT}/upload-info.json`, JSON.stringify(info, null, 2));
  await browser.close();
})();
