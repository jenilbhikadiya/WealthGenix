// The whole site in a real browser, as a visitor uses it, in both flavors.
//   node tests/site-e2e.mjs [screenshot folder]
// Starts its own servers (mock AI model, temporary database). Needs Playwright.
import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = process.argv[2] || null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wg-e2e-"));
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const procs = [];
const up = async (args, env, url) => {
  procs.push(spawn("python3", args, { cwd: WEB, env: { ...process.env, ...env }, stdio: "ignore" }));
  for (let i = 0; i < 80; i++) { try { await fetch(url); return; } catch (_) { await new Promise(r => setTimeout(r, 100)); } }
  throw new Error("did not start: " + args.join(" "));
};
const mfc = await freePort(), llm = await freePort(), nj = await freePort(), user = await freePort();
await up(["tests/mock_llm.py", String(llm), "ok"], {}, `http://127.0.0.1:${llm}/`);
const env = { XRAY_LLM_BASE_URL: `http://127.0.0.1:${llm}/v1`, XRAY_LLM_MODEL: "mock", XRAY_LIVE_DATA: "0", XRAY_TOP_WARM: "0", XRAY_CHAT_LOG: "0", XRAY_STT_URL: "", XRAY_TTS_URL: "" };
await up(["tests/mock_mfc.py", String(mfc), tmp], {}, `http://127.0.0.1:${mfc}/`);
// nj: test login and a stand-in MF Central. user: nothing set up, as on a new server.
const withMfc = { XRAY_MFC_ENV: "prod", XRAY_DEMO_MOBILE: "9876543210", XRAY_DEMO_OTP: "1234", XRAY_MFC_BASE_URL: `http://127.0.0.1:${mfc}`, XRAY_MFC_PAGE_URL: `http://127.0.0.1:${mfc}`, XRAY_MFC_URL_KEY: "test/url+key/of-32-characters-00", XRAY_MFC_CLIENT_ID: "test-client", XRAY_MFC_CLIENT_SECRET: "test:secret+/=",
  XRAY_MFC_USERNAME: "test user", XRAY_MFC_PASSWORD: "p&ss=word", XRAY_MFC_ENCRYPTION_KEY: "test-key", XRAY_MFC_AES_IV: "0123456789abcdef",
  XRAY_MFC_PRIVATE_KEY_FILE: path.join(tmp, "private.njl"), XRAY_MFC_PUBLIC_KEY_FILE: path.join(tmp, "public.njl") };
for (const [port, flavor] of [[nj, "nj"], [user, "user"]])
  await up(["server.py", "--port", String(port), "--flavor", flavor], { ...env, ...(flavor === "nj" ? withMfc : { XRAY_MFC_ENV: "off", XRAY_DEMO_MOBILE: "", XRAY_SMS_URL: "" }), XRAY_DB_FILE: path.join(tmp, flavor + ".db"), XRAY_LEADS_FILE: path.join(tmp, flavor + ".jsonl") }, `http://127.0.0.1:${port}/api/health`);

let failed = 0;
const browser = await chromium.launch();
const ok = (name, cond, extra = "") => { console.log(`${cond ? "ok  " : "FAIL"} ${name}${cond ? "" : "  " + extra}`); if (!cond) failed++; };
async function visit(name, { port = nj, query = "", phone = false }, steps) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 820 }, isMobile: phone, hasTouch: phone });
  const p = await ctx.newPage(), errors = [];
  p.setDefaultTimeout(12000);
  p.on("pageerror", e => errors.push(e.message));
  p.on("console", m => { if (/Content Security Policy|Refused to/.test(m.text())) errors.push(m.text().slice(0, 200)); });
  const t = (n, c, x) => ok(`${name}: ${n}`, c, x);
  t.shot = async n => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name.replace(/\W+/g, "-")}-${n}.jpg`), type: "jpeg", quality: 75 }); };
  t.fits = async n => { const o = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); t(`${n} fits the screen width`, o <= 0, `${o}px too wide`); };
  try { await p.goto(`http://127.0.0.1:${port}/${query}`, { waitUntil: "domcontentloaded" }); await steps(p, t); } catch (e) { t("ran to the end", false, e.message.split("\n")[0]); await t.shot("failed"); }
  t("no script or security-policy errors", !errors.length, errors.join(" | "));
  await ctx.close();
}
async function login(p) {
  await p.click(".hero-cta a");
  await p.fill("#loginMobile", "9876543210"); await p.click("#loginSend");
  await p.waitForSelector("#otpBoxes input"); await p.locator("#otpBoxes input").first().focus(); await p.keyboard.type("1234");
  await p.waitForSelector("#login", { state: "hidden" });
}
const scanned = p => p.waitForFunction(() => document.body.classList.contains("report-mode") && +document.querySelector("#scoreVal").textContent > 0, null, { timeout: 25000 });

// What the form and the "about you" step ask for; nothing is filled in for the visitor any more.
const about = async (p, form, { sip = "20000" } = {}) => { for (const [k, v] of Object.entries({ age: "34", sip, goalName: "Child's education", goalAmount: "3000000", goalYears: "9" })) await p.fill(`${form} [name=${k}]`, v); };
let jobs = [];
for (const phone of [false, true]) for (const lang of phone ? ["hi"] : ["en", "gu"]) jobs.push(["scan " + lang + (phone ? " phone" : ""), { query: `?lang=${lang}`, phone }, async (p, t) => {
  await p.click(".hero-cta a"); // right away: the login must not wait for live data
  t("the scan button opens the login at once", await p.isVisible("#loginMobile"));
  await p.keyboard.press("Escape"); await login(p);
  await p.waitForSelector("#mfcSkip", { state: "visible" }); await p.click("#mfcSkip");
  await t.fits("home");
  const sip = String(7350 + ["en", "hi", "gu"].indexOf(lang)), who = `Asha ${lang} Mehta`; await p.click("[data-tab=manual]"); await p.fill("#manualForm [name=name]", who); // the jobs share one login: a name and a SIP each
  t("the form starts empty, with no made-up funds", (await p.locator(".h-row").count()) === 1 && !(await p.inputValue(".h-row [name=invested]")) && !/Apex|Horizon|Zenith|Pinnacle/.test(await p.locator(".h-row [name=fund]").innerText()));
  await p.selectOption(".h-row [name=kind]", "stock"); await p.fill(".h-row [name=name]", "HDFC Bank"); await p.fill(".h-row [name=years]", "2");
  await p.locator(".h-row [name=invested]").first().fill("245678"); await p.locator(".h-row [name=value]").first().fill("301234.55"); await p.fill("#manualForm [name=sip]", "7350"); // any amount is fine
  t("age and goal start empty", !(await p.inputValue("#manualForm [name=age]")) && !(await p.inputValue("#manualForm [name=goalAmount]")));
  await about(p, "#manualForm", { sip }); await p.focus("#manualForm [name=goalAmount]"); t("the amount is read back in words", /₹30 /.test(await p.innerText(".inr-tip")));
  await p.click("#manualForm [type=submit]"); await scanned(p);
  const own = { en: /^[\x00-\u08ff\u2000-\u20ff→]*$/, hi: /[\u0900-\u097F]/, gu: /[\u0A80-\u0AFF]/ };
  const foreign = re => p.evaluate(re => [...document.querySelectorAll("#rulesTop b, #rulesTop span, #rulesList .rm-rule b, #rulesList .rm-rule p, #switchGrid .why")].map(x => x.textContent).filter(x => !new RegExp(re).test(x) || /[{}]|undefined|NaN/.test(x)), re.source);
  let left = await foreign(own[lang]); t("findings and better options are in the language", !left.length, left.slice(0, 3).join(" | "));
  await p.click("#rulesOpen"); await p.waitForTimeout(300); await t.fits("the findings popup"); await t.shot("rules"); await p.keyboard.press("Escape");
  if (await p.isVisible("#switchBlock")) { await p.locator("#switchBlock").scrollIntoViewIfNeeded(); await p.waitForTimeout(500); await t.shot("options"); }
  for (const to of ["hi", "gu", "en", lang]) { // switching the language rewrites the findings at once
    await p.evaluate(to => window.I18N.set(to), to); left = await p.evaluate(re => [...document.querySelectorAll("#rulesTop span, #rulesList .rm-rule p")].map(x => x.textContent).filter(x => !new RegExp(re).test(x)), own[to].source);
    t(`findings follow a switch to ${to}`, !left.length, left.slice(0, 2).join(" | "));
  }
  await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await p.waitForFunction(() => scrollY === 0);
  await t.fits("report");
  t("every holding is in the table, with its gain", (await p.locator("#holdTable tbody tr").count()) === 1 && /HDFC Bank/.test(await p.innerText("#holdTable")) && /22\.6%/.test(await p.innerText("#holdTable td.c-gain")));
  t("nothing to compare a first scan with", await p.isHidden("#sinceCard"));
  t("the crash test is there", (await p.locator(".crash-row").count()) === 3);
  t("nothing undefined, null or NaN on the page", !/undefined|\bnull\b|NaN/.test(await p.evaluate(() => document.querySelector("#report").innerText)));
  const print = await p.evaluate(() => { dispatchEvent(new Event("beforeprint")); const r = { bars: [...document.querySelectorAll("#charts .fill")].every(e => e.style.width), text: !document.querySelector("#aiHeadline")._finish }; dispatchEvent(new Event("afterprint")); return r; });
  t("the PDF is complete", print.bars && print.text, JSON.stringify(print));
  t("the outline is open beside the report, and closed on a phone", (await p.isVisible("#outline")) === !phone);
  if (!phone) { await p.click("#outlineClose"); t("closing it gives the full width", await p.waitForSelector("#outline", { state: "hidden" }).then(() => true, () => false)); }
  await p.click("#outlineBtn"); await p.waitForTimeout(500);
  t("the outline lists every chart", (await p.locator("#repNav .ol-sub").count()) >= (await p.locator("#charts .chart-card").count()));
  await p.click('#repNav [data-to="needs"]'); await p.waitForFunction(() => { const y = scrollY, same = y === window._y; window._y = y; return same && y > 100; }, null, { polling: 400 });
  const top = await p.evaluate(() => document.querySelector("#needs").getBoundingClientRect().top);
  t("a shortcut goes to its section", top > 0 && top < 300, `top ${top}`);
  t("the outline stays beside the report, and closes on a phone", (await p.isVisible("#outline")) === !phone);
  t("the shortcut is marked", (await p.getAttribute('#repNav [data-to="needs"]', "aria-current")) === "true");
  await t.shot("needs");
  t("every call and WhatsApp button has the number in config.js", await p.evaluate(() => { const l = [...document.querySelectorAll('#report a[href^="tel:"], #report a[href*="wa.me"]')], n = window.XRAY_CONFIG.advisorLine.phone.slice(-10), real = !/0{6}/.test(n); return real ? l.length > 1 && l.every(a => a.href.includes(n)) : !l.length; }));
  await p.evaluate(() => document.querySelector("#njBanner [data-lead]").click());
  t("the contact consent is not ticked for them", !(await p.isChecked("#leadSubmit [type=checkbox]")));
  t("the mobile is filled in from the login", (await p.inputValue("#leadSubmit [name=phone]")) === "9876543210");
  await p.route("**/api/lead", r => r.fulfill({ status: 500, body: "{}" }));
  await p.check("#leadSubmit [type=checkbox]"); await p.click("#leadSubmit button"); await p.waitForTimeout(500);
  t("a failed booking never says booked", await p.isHidden("#leadDone"));
  await p.unroute("**/api/lead"); await p.click("#leadSubmit button"); await p.waitForSelector("#leadDone", { state: "visible" });
  await t.shot("booked");
  await p.locator("#leadDone [data-close]").click();
  const mode = on => p.waitForFunction(on => document.body.classList.contains("report-mode") === on, on, { timeout: 4000 }).then(() => true, () => false);
  await p.evaluate(() => history.back()); t("Back returns to the home view", await mode(false));
  await p.evaluate(() => history.forward()); t("Forward opens the report again", await mode(true));
  await p.evaluate(() => document.querySelector("#againBtn").click()); t("New scan leaves the report", await mode(false));
  await p.reload(); await p.waitForSelector(".scan-item"); t("the scan is saved and still there after a reload", (await p.locator(".scan-item").count()) >= 1);
  await p.locator(".scan-item", { hasText: who }).locator("h3").first().click(); await scanned(p); await p.click("#editBtn"); await p.waitForTimeout(400);
  t("the form holds the last scan", (await p.inputValue(".h-row [name=name]")) === "HDFC Bank" && (await p.inputValue("#manualForm [name=goalYears]")) === "9" && (await p.inputValue("#manualForm [name=name]")) === who);
  await p.fill(".h-row [name=value]", "401234"); await p.click("#manualForm [type=submit]"); await p.waitForTimeout(600); await scanned(p); await p.waitForSelector("#sinceCard", { state: "visible" });
  t("the change since the last scan is shown", /\+₹(1 L|99,999)/.test(await p.innerText("#sinceCard")), await p.innerText("#sinceCard")); await t.fits("report again"); await t.shot("since");
}]);
for (const phone of [false, true]) jobs.push(["MF Central" + (phone ? " phone" : ""), { phone, query: phone ? "?lang=hi" : "" }, async (p, t) => {
  await login(p); await p.waitForSelector("#mfcGo", { state: "visible" }); await t.shot("intro"); await p.click("#mfcGo");
  t("the mobile comes from the login", (await p.inputValue("#mfcPhone")) === "9876543210");
  await p.fill("#mfcPan", "abcd"); await p.click("#mfcYes"); t("a wrong PAN is caught", await p.isVisible("#mfcError"));
  await p.fill("#mfcPan", "abcde1234f"); await p.click("#mfcYes"); await p.waitForFunction(() => !document.querySelector("#mfcYes").disabled);
  t("an unknown mobile is explained", await p.isVisible("#mfcError") && await p.isVisible("#mfcPan")); await t.shot("consent");
  await p.fill("#mfcPhone", "98250 12345"); await p.click("#mfcYes"); await p.waitForSelector("#mfcOpen", { state: "visible" }); await t.fits("the approval step"); await t.shot("approve");
  const qr = (text, name = "qr.png") => ({ name, mimeType: "image/png", buffer: Buffer.from(text, "latin1") });
  await p.click("#mfcVerify"); t("a missing QR code is caught", await p.isVisible("#mfcError"));
  const [page] = await Promise.all([p.waitForEvent("popup"), p.click("#mfcOpen")]);
  await page.waitForSelector("#done"); await page.click("#done"); await page.waitForSelector("#mfcQr", { state: "attached" });
  t("MF Central's page sends them back to the QR step", await page.isVisible("#mfcQrForm") && !(await page.isVisible("#mfcOpen")) && !/mfc=|reqId/.test(page.url()), page.url());
  if (phone) await page.close(); else p = page; // the QR code can be uploaded in either tab
  await p.setInputFiles("#mfcQr", qr("\x89PNG wrong")); await t.shot("qr"); await p.click("#mfcVerify"); await p.waitForSelector("#mfcError", { state: "visible" });
  t("a wrong QR code is explained", await p.isVisible("#mfcQrForm")); if (!phone) await p.screenshot({ path: path.join(SHOTS || tmp, "MF-Central-back.jpg"), type: "jpeg" });
  await p.setInputFiles("#mfcQr", qr("\x89PNG\r\n\x1a\na stand-in QR code")); await p.click("#mfcVerify");
  await p.waitForSelector("#aboutModal", { state: "visible" }); await about(p, "#aboutForm"); await t.fits("about you"); await t.shot("about"); await p.click("#aboutForm [type=submit]"); await scanned(p);
  const text = await p.innerText("#report");
  t("the report shows the fetched funds", /Parag Parikh/.test(text) && /HDFC Flexi/.test(text) && !/Apex|Sold Fund/.test(text));
  t("the PAN is not kept in the browser", !(await p.evaluate(() => JSON.stringify(localStorage) + document.querySelector("#report").innerText)).includes("ABCDE1234F") && !(await p.inputValue("#mfcPan")));
  await t.fits("report"); await t.shot("report");
}]);
jobs.push(["statement upload", {}, async (p, t) => {
  await login(p); await p.waitForSelector("#mfcSkip", { state: "visible" }); await p.click("#mfcSkip");
  await p.click("[data-tab=cas]"); await p.setInputFiles("#casFile", path.join(WEB, "samples/sample-cas.pdf"));
  await p.fill("#casPass", "WRONG"); await p.click("#casRead"); await p.waitForSelector(".cas-err"); t("a wrong password is explained", true);
  await p.fill("#casPass", "ABCDE1234F"); await p.click("#casRead"); await p.waitForSelector("#casRun");
  t("the holdings are found", (await p.locator(".cas-r").count()) > 2);
  await p.click("#casRun"); await p.waitForSelector("#aboutModal", { state: "visible" });
  await p.fill("#aboutForm [name=age]", ""); await p.click("#aboutForm [type=submit]"); await p.waitForTimeout(300); t("no scan without an age and a goal", !(await p.evaluate(() => document.body.classList.contains("report-mode"))));
  await about(p, "#aboutForm"); await p.click("#aboutForm [type=submit]"); await scanned(p); t("a share with no buy date has no made-up yearly return", !/28\.1% a year/.test(await p.innerText("#report"))); t("the report opens", true);
}]);
jobs.push(["goal and chat", {}, async (p, t) => {
  await login(p); await p.waitForSelector("#mfcSkip", { state: "visible" }); await p.click("#mfcSkip");
  await p.click("[data-tab=goal]"); await p.click("#goalForm [type=submit]"); await p.waitForSelector("#goalResult", { state: "visible" });
  t("the goal plan has numbers", /₹[\d,.]+/.test(await p.innerText("#goalResult")));
  await p.evaluate(() => window.ChatUI.open()); await p.fill("#chatInput", "What is a SIP?"); await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.querySelectorAll("#chatLog .msg.bot").length >= 2 && document.querySelector("#chatLog").innerText.length > 80, null, { timeout: 20000 });
  t("the chat answers", !/not responding/.test(await p.innerText("#chatLog")));
}]);
jobs.push(["E-Wealth", { query: "?role=ewealth" }, async (p, t) => {
  await scanned(p); await t.fits("report"); t("the report opens without a login", await p.isHidden("#login"));
  await p.click("#againBtn"); await p.click("[data-tab=manual]"); await p.selectOption(".h-row [name=kind]", "fd"); await p.fill(".h-row [name=name]", "SBI FD");
  await p.fill(".h-row [name=invested]", "100000"); await p.fill(".h-row [name=value]", "120000"); await p.click("#manualForm [type=submit]"); // no years: optional
  await p.waitForFunction(() => document.body.classList.contains("report-mode") && /SBI FD/.test(document.querySelector("#holdTable").innerText), null, { timeout: 25000 }); t("an outside holding joins the NJ ones", (await p.locator("#holdTable tbody tr").count()) > 3);
}]);
for (const phone of [false, true]) jobs.push(["partner desk" + (phone ? " phone" : ""), { query: "?role=partner", phone }, async (p, t) => {
  await p.waitForSelector("#pdList > *"); t("clients are listed", (await p.locator("#pdList > *").count()) > 1); await t.fits("desk"); await t.shot("desk");
}]);
jobs.push(["real visitors", { port: user, query: "?demo=1&api=http://127.0.0.1:9", phone: true }, async (p, t) => {
  t("no demo role switch", (await p.locator("#roleSelect").count()) === 0);
  await p.click(".hero-cta a"); await p.waitForSelector("#manualForm", { state: "visible" });
  t("no login while no OTP can be sent", await p.isHidden("#login"));
  t("no MF Central while it is not set up", (await p.locator("#mfc, [data-tab=aa]").count()) === 0 && !/MF Central/.test(await p.innerText("main")));
  const funds = await p.locator(".h-row [name=fund]").first().innerText();
  t("no made-up funds to choose from", !/Apex|Horizon|Zenith|Pinnacle/.test(funds), funds);
  await p.fill("#manualForm [name=name]", "Asha"); await p.click("#manualForm [type=submit]"); await p.waitForTimeout(400);
  t("a fund row left empty stops the scan", !(await p.evaluate(() => document.body.classList.contains("report-mode"))));
  await p.selectOption(".h-row [name=kind]", "fd"); await p.fill(".h-row [name=name]", "SBI FD"); await p.fill(".h-row [name=invested]", "100000"); await p.fill(".h-row [name=value]", "120000"); await p.fill(".h-row [name=years]", "3"); await about(p, "#manualForm"); await p.click("#manualForm [type=submit]"); await scanned(p);
  t("no made-up partner", /Jenil Bhikadiya/.test(await p.innerText("#partnerCard")) && !/Priya|★|undefined/.test(await p.innerText("#partnerCard")));
  await t.fits("report"); await t.shot("report");
}]);
if (process.env.ONLY) jobs = jobs.filter(j => j[0].includes(process.env.ONLY)); // ONLY="scan en" runs one part
while (jobs.length) await Promise.all(jobs.splice(0, 4).map(j => visit(...j)));
await browser.close();
procs.forEach(p => p.kill());
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
