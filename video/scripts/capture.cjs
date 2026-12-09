// Capture real X-Ray website screens for the video.
// Run the site first:  cd website && python3 server.py   (port 8080)
// Then:                node scripts/capture.cjs  [BASE=http://localhost:8080]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8080';
const OUT = path.resolve(__dirname, '../public/screens');
fs.mkdirSync(OUT, { recursive: true });
const layout = {};

const settle = (page, ms = 600) => page.evaluate(() => document.fonts.ready).then(() => page.waitForTimeout(ms));
async function revealAll(page) {
  // scroll through so IntersectionObserver reveals + count-ups fire, then return to top
  const h = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < h; y += 500) { await page.evaluate((y) => window.scrollTo(0, y), y); await page.waitForTimeout(120); }
  await page.waitForTimeout(1500);
  await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in', 'visible', 'is-in', 'show')));
}
async function boxes(page, name, sels) {
  layout[name] = await page.evaluate((sels) => {
    const o = { pageH: document.documentElement.scrollHeight, pageW: document.documentElement.clientWidth };
    for (const s of sels) { const e = document.querySelector(s); if (e) { const r = e.getBoundingClientRect(); o[s] = { x: r.x + scrollX, y: r.y + scrollY, w: r.width, h: r.height }; } }
    return o;
  }, sels);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  // hide custom cursor glow so the video cursor is the only one
  // hide the custom cursor glow (the video draws its own cursor) and the offline 'demo mode' labels
  const hideCss = '#cursorGlow{display:none!important} #rSource,#aiPill,#chatModel{visibility:hidden!important}';

  // 1. hero
  await page.goto(`${BASE}/?demo=1&lens=0&theme=dark`, { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: hideCss });
  await settle(page, 2500);
  await page.screenshot({ path: `${OUT}/hero.png` });

  // 2. scan section: manual + AA
  await page.evaluate(() => document.querySelector('#scan').scrollIntoView({ block: 'start' }));
  await settle(page, 1500);
  await page.screenshot({ path: `${OUT}/scan-default.png` });
  await page.click('.tab[data-tab="aa"]').catch(() => {});
  await page.waitForTimeout(500);
  await page.fill('#aaMobile', '9876543210').catch(() => {});
  await settle(page, 800);
  await page.screenshot({ path: `${OUT}/scan-aa.png` });
  await boxes(page, 'scan', ['#scan', '#aaBtn', '#aaMobile', '.tab[data-tab="aa"]', '#manualForm', '#sampleGrid']);
  await page.click('.tab[data-tab="manual"]').catch(() => {});
  await page.waitForTimeout(600);
  // fill the manual form with Riya's real portfolio (same as the 'riya' sample)
  // exactly five mutual-fund rows (the default form may hold other asset types)
  for (let i = 0; i < 12 && (await page.locator('#holdingRows .h-row').count()) > 5; i++) await page.locator('#holdingRows .h-row .rm').last().click();
  for (let i = 0; i < 12 && (await page.locator('#holdingRows .h-row').count()) < 5; i++) await page.click('#addRow');
  await page.evaluate(() => document.querySelectorAll('#holdingRows .h-row select[name=kind]').forEach((el) => { const o = [...el.options].find((o) => /mf|mutual/i.test(o.value + o.text)); if (o && el.value !== o.value) { el.value = o.value; el.dispatchEvent(new Event('change', { bubbles: true })); } }));
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const form = document.querySelector('#manualForm');
    const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
    const vals = { name: 'Riya Kapoor', age: '32', city: 'Surat', sip: '25000' };
    for (const [k, v] of Object.entries(vals)) { const el = form.querySelector(`[name=${k}]`); if (el) set(el, v); }
    form.querySelectorAll('input, select').forEach((el) => {
      const n = el.name || '';
      if (/goal.*(name|title)|goalName/i.test(n) || (el.tagName === 'SELECT' && /goal/i.test(n))) { if (el.tagName === 'SELECT') { const o = [...el.options].find((o) => /home/i.test(o.text)); if (o) set(el, o.value); } else set(el, 'Home down payment'); }
      if (/goal.*amount|goalAmount|target/i.test(n)) set(el, '5000000');
      if (/goal.*years|years.*goal|goalYears/i.test(n)) set(el, '3');
    });
    const rows = [['apex-blue', 350000, 432000], ['horizon-lc', 300000, 362000], ['summit-100', 250000, 296000], ['zenith-value', 200000, 211000], ['pinnacle-small', 150000, 228000]];
    document.querySelectorAll('#holdingRows .h-row').forEach((r, i) => {
      const d = rows[i]; if (!d) return;
      set(r.querySelector('select[name=fund]'), d[0]); set(r.querySelector('[name=invested]'), d[1]); set(r.querySelector('[name=value]'), d[2]); set(r.querySelector('[name=years]'), 3);
    });
    console.log([...form.querySelectorAll('[name]')].map((e) => e.name + '=' + e.value).join(' '));
  });
  page.on('console', (m) => console.log('page:', m.text().slice(0, 300)));
  await page.evaluate(() => document.querySelector('#scan').scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/scan-manual.png` });

  // 3. scan overlay mid-run + report
  await page.goto(`${BASE}/?sample=riya&autorun=1&demo=1&lens=0&theme=dark`, { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: hideCss });
  for (let i = 0; i < 12; i++) { await page.waitForTimeout(350); const vis = await page.evaluate(() => { const o = document.querySelector('#scanOverlay'); return o && getComputedStyle(o).display !== 'none' && getComputedStyle(o).visibility !== 'hidden' && o.getBoundingClientRect().height > 0 && getComputedStyle(o).opacity > 0.5; }); if (vis) await page.screenshot({ path: `${OUT}/overlay-${i}.png` }); }
  await page.waitForSelector('#scanOverlay', { state: 'hidden', timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await revealAll(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page, 1500);
  await page.screenshot({ path: `${OUT}/report-full.png`, fullPage: true });
  await boxes(page, 'report', ['#report', '#scoreVal', '#aiHeadline', '#kpis', '#njBanner', '#findings', '#perfChart', '#allocChart', '#goalFill', '#actions', '#switchBlock', '#switchGrid', '#partnerCard', '#chat', '#findings > *:nth-child(1)', '#findings > *:nth-child(2)', '#findings > *:nth-child(3)', '#findings > *:nth-child(4)', '#findings > *:nth-child(5)', '#switchGrid > *:nth-child(1)', '#switchGrid a, #switchGrid button']);

  // 4. lead flow
  await page.evaluate(() => document.querySelector('#partnerCard').scrollIntoView({ block: 'center' }));
  await settle(page, 800);
  const btn = page.locator('#partnerCard button, #partnerCard a').filter({ hasText: /fix|partner|call|book/i }).first();
  await btn.click().catch((e) => console.log('no partner btn', e.message));
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/lead-form.png` });
  await page.fill('#leadForm [name=phone]', '9876543210').catch((e) => console.log('phone', e.message));
  await page.click('#leadSubmit').catch((e) => console.log('submit', e.message));
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${OUT}/lead-done.png` });
  await boxes(page, 'lead', ['#leadModal .modal, #leadModal > *', '#leadDone', '#leadCard']);

  // 5. NJ client
  await page.goto(`${BASE}/?sample=arjun&autorun=1&demo=1&fast=1&lens=0&theme=dark`, { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: hideCss });
  await page.waitForSelector('#scanOverlay', { state: 'hidden', timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await page.evaluate(() => document.querySelector('#report').scrollIntoView({ block: 'start' }));
  await settle(page, 2000);
  await page.screenshot({ path: `${OUT}/report-arjun.png` });

  fs.writeFileSync(`${OUT}/layout.json`, JSON.stringify(layout, null, 2));
  await browser.close();
  console.log('done', JSON.stringify(layout.report).slice(0, 600));
})();
