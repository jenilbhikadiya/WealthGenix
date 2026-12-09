// Capture the extended feature set (CAS upload, AA consent, what-if, Tax X-Ray, multi-asset Vikram,
// Family X-Ray, Hindi/Gujarati, proof of trust). Site: cd website && PORT=8082 python3 server.py
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8082';
const OUT = path.resolve(__dirname, '../public/screens2');
fs.mkdirSync(OUT, { recursive: true });
const HIDE = 'html,body{scroll-behavior:auto!important} #cursorGlow{display:none!important} #rSource,#aiPill,#chatModel{visibility:hidden!important}';
const Q = 'demo=1&theme=dark';
const info = {};

async function open(page, url, wait = 0) {
  await page.goto(`${BASE}/${url}`, { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: HIDE });
  await page.evaluate(() => document.fonts.ready);
  if (wait) await page.waitForTimeout(wait);
}
async function report(page, url) {
  await open(page, url);
  await page.waitForSelector('#scanOverlay', { state: 'hidden', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2500);
  // trigger reveals
  const h = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < h; y += 600) { await page.evaluate((y) => scrollTo(0, y), y); await page.waitForTimeout(80); }
  await page.evaluate(() => document.querySelectorAll('.reveal').forEach((e) => e.classList.add('in', 'visible', 'is-in', 'show')));
  await page.waitForTimeout(1200);
}
async function shotEl(page, sel, name, pad = 0) {
  const el = typeof sel === 'string' ? page.locator(sel).first() : sel;
  await el.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(700);
  const b = await el.boundingBox();
  if (!b) { console.log('missing', name); return; }
  await page.screenshot({ path: `${OUT}/${name}.png`, clip: { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: b.width + pad * 2, height: b.height + pad * 2 } });
  info[name] = { w: b.width + pad * 2, h: b.height + pad * 2 };
}
async function view(page, sel, name, block = 'center') {
  await page.evaluate(([s, b]) => { const e = document.querySelector(s); if (!e) return; e.scrollIntoView({ block: b }); if (b === 'start') scrollBy(0, -90); }, [sel, block]);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/${name}.png` });
  info[name] = { w: 1920, h: 1080 };
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', e.message));

  // 1. CAS upload with the sample statement
  await open(page, `?${Q}`, 1500);
  await page.evaluate(() => document.querySelector('#scan').scrollIntoView({ block: 'start' }));
  await page.click('.tab[data-tab="cas"]'); await page.waitForTimeout(500);
  await view(page, '#casDrop', 'cas-empty');
  await page.click('#casSample'); await page.waitForTimeout(300);
  if (await page.locator('#casRead').isVisible()) { await page.click('#casRead').catch(() => {}); }
  await page.waitForTimeout(3500);
  await view(page, '#casResult', 'cas-result');

  // 2. Account Aggregator consent card
  await page.click('.tab[data-tab="aa"]'); await page.waitForTimeout(500);
  await page.fill('#aaMobile', '9876543210');
  await page.click('#aaBtn'); await page.waitForTimeout(1500);
  await view(page, '#consentCard', 'aa-consent');
  await shotEl(page, '#consentCard', 'aa-consent-card', 16);

  // 3. Riya: what-if before/after + data-stays badge
  await report(page, `?sample=riya&autorun=1&fast=1&lens=0&${Q}`);
  await view(page, '#report', 'riya-top', 'start');
  await shotEl(page, '#whatIf', 'whatif-before', 16);
  await page.check('#wiSwitch').catch(async () => { await page.click('#wiSwitch'); });
  await page.waitForTimeout(1500);
  await shotEl(page, '#whatIf', 'whatif-after', 16);
  info.whatifText = await page.locator('#whatIf').innerText();

  // 4. Vikram multi-asset
  await report(page, `?sample=vikram&autorun=1&fast=1&lens=0&${Q}`);
  await view(page, '#report', 'vikram-top', 'start');
  await shotEl(page, '#mixCard', 'vikram-mix', 16);
  await shotEl(page, '#findings', 'vikram-findings', 16);
  const tax = page.locator('#findings > *').filter({ hasText: /Tax X-Ray/i }).first();
  await shotEl(page, tax, 'tax-card', 12);
  info.taxText = await tax.innerText().catch(() => '');
  info.findingTitles = await page.locator('#findings > *').evaluateAll((els) => els.map((e) => e.innerText.split('\n').slice(0, 3).join(' | ')));
  info.vikramHead = await page.locator('#aiHeadline').innerText();

  // 5. Languages
  await report(page, `?sample=vikram&autorun=1&fast=1&lens=0&lang=hi&${Q}`);
  await view(page, '#report', 'vikram-hi', 'start');
  await report(page, `?sample=vikram&autorun=1&fast=1&lens=0&lang=gu&${Q}`);
  await view(page, '#report', 'vikram-gu', 'start');
  await open(page, `?${Q}`, 1200);
  await page.click('#langBtn').catch(() => {}); await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/lang-menu.png` });

  // 6. Family X-Ray (business lens on, for the leadership view)
  await open(page, `?lens=1&${Q}`, 1200);
  await page.evaluate(() => document.querySelector('#scan').scrollIntoView({ block: 'start' }));
  await page.click('.tab[data-tab="family"]'); await page.waitForTimeout(600);
  await view(page, '#famRows', 'family-form');
  await page.click('#famRun');
  await page.waitForSelector('#scanOverlay', { state: 'hidden', timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(3000);
  await view(page, '#familyCard', 'family-view');
  await shotEl(page, '#familyCard', 'family-card', 16);
  await shotEl(page, '#bizLens', 'family-lens', 8);
  info.familyText = await page.locator('#familyCard').innerText().catch(() => '');
  info.familyLens = await page.locator('#bizLens').innerText().catch(() => '');

  // 7. Proof of trust
  await open(page, `?${Q}`, 1200);
  await shotEl(page, '#trust', 'trust', 0);
  await view(page, '#trust', 'trust-view', 'start');

  fs.writeFileSync(`${OUT}/info.json`, JSON.stringify(info, null, 2));
  await browser.close();
  console.log(JSON.stringify(info, null, 1).slice(0, 4000));
})();
