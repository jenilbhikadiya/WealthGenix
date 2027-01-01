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
const llm = await freePort(), nj = await freePort(), user = await freePort();
await up(["tests/mock_llm.py", String(llm), "ok"], {}, `http://127.0.0.1:${llm}/`);
const env = { XRAY_LLM_BASE_URL: `http://127.0.0.1:${llm}/v1`, XRAY_LLM_MODEL: "mock", XRAY_LIVE_DATA: "0", XRAY_TOP_WARM: "0", XRAY_CHAT_LOG: "0", XRAY_STT_URL: "", XRAY_TTS_URL: "" };
for (const [port, flavor] of [[nj, "nj"], [user, "user"]])
  await up(["server.py", "--port", String(port), "--flavor", flavor], { ...env, XRAY_DB_FILE: path.join(tmp, flavor + ".db"), XRAY_LEADS_FILE: path.join(tmp, flavor + ".jsonl") }, `http://127.0.0.1:${port}/api/health`);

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

const jobs = [];
for (const phone of [false, true]) for (const lang of phone ? ["hi"] : ["en", "gu"]) jobs.push(["scan " + lang + (phone ? " phone" : ""), { query: `?lang=${lang}&theme=${phone ? "dark" : "light"}`, phone }, async (p, t) => {
  await p.click(".hero-cta a"); // right away: the login must not wait for live data
  t("the scan button opens the login at once", await p.isVisible("#loginMobile"));
  await p.keyboard.press("Escape"); await login(p);
  await p.waitForSelector("#mfcSkip", { state: "visible" }); await p.click("#mfcSkip");
  await t.fits("home");
  await p.click("[data-tab=manual]"); await p.fill("#manualForm [name=name]", "Asha Mehta");
  await p.locator(".h-row [name=invested]").first().fill("245678"); await p.locator(".h-row [name=value]").first().fill("301234.55"); await p.fill("#manualForm [name=sip]", "7350"); // any amount is fine
  await p.click("#manualForm [type=submit]"); await scanned(p);
  await t.fits("report");
  t("the crash test is there", (await p.locator(".crash-row").count()) === 3);
  t("nothing undefined, null or NaN on the page", !/undefined|\bnull\b|NaN/.test(await p.evaluate(() => document.querySelector("#report").innerText)));
  const print = await p.evaluate(() => { dispatchEvent(new Event("beforeprint")); const r = { theme: document.documentElement.getAttribute("data-theme"), bars: [...document.querySelectorAll("#charts .fill")].every(e => e.style.width), text: !document.querySelector("#aiHeadline")._finish }; dispatchEvent(new Event("afterprint")); return { ...r, back: document.documentElement.getAttribute("data-theme") }; });
  t("the PDF is light and complete, then the theme comes back", print.theme === "light" && print.bars && print.text && print.back === (phone ? "dark" : "light"), JSON.stringify(print));
  await p.click('#repNav [data-to="needs"]'); await p.waitForFunction(() => { const y = scrollY, same = y === window._y; window._y = y; return same && y > 100; }, null, { polling: 400 });
  const top = await p.evaluate(() => document.querySelector("#needs").getBoundingClientRect().top);
  t("a shortcut goes to its section", top > 0 && top < 300, `top ${top}`);
  t("the shortcut is marked", (await p.getAttribute('#repNav [data-to="needs"]', "aria-current")) === "true");
  await t.shot("needs");
  t("no call or WhatsApp button for a placeholder number", (await p.locator('#report a[href^="tel:"], #report a[href*="wa.me"]').count()) === 0);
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
}]);
jobs.push(["MF Central", {}, async (p, t) => {
  await login(p); await p.waitForSelector("#mfcGo", { state: "visible" }); await p.click("#mfcGo"); await p.click("#mfcYes"); await scanned(p);
  t("the report opens", await p.isVisible("#rName"));
}]);
jobs.push(["statement upload", {}, async (p, t) => {
  await login(p); await p.waitForSelector("#mfcSkip", { state: "visible" }); await p.click("#mfcSkip");
  await p.click("[data-tab=cas]"); await p.setInputFiles("#casFile", path.join(WEB, "samples/sample-cas.pdf"));
  await p.fill("#casPass", "WRONG"); await p.click("#casRead"); await p.waitForSelector(".cas-err"); t("a wrong password is explained", true);
  await p.fill("#casPass", "ABCDE1234F"); await p.click("#casRead"); await p.waitForSelector("#casRun");
  t("the holdings are found", (await p.locator(".cas-r").count()) > 2);
  await p.click("#casRun"); await scanned(p); t("the report opens", true);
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
}]);
for (const phone of [false, true]) jobs.push(["partner desk" + (phone ? " phone" : ""), { query: "?role=partner", phone }, async (p, t) => {
  await p.waitForSelector("#pdList > *"); t("clients are listed", (await p.locator("#pdList > *").count()) > 1); await t.fits("desk"); await t.shot("desk");
}]);
jobs.push(["real visitors", { port: user, query: "?demo=1&api=http://127.0.0.1:9", phone: true }, async (p, t) => {
  t("no demo role switch", (await p.locator("#roleSelect").count()) === 0);
  await p.click(".hero-cta a"); await p.fill("#loginMobile", "9825012345"); await p.click("#loginSend"); await p.waitForSelector("#loginError", { state: "visible" });
  t("the ?api= option is ignored", /registered/.test(await p.innerText("#loginError")));
  await p.click("#loginSkip"); await p.waitForSelector("#manualForm");
  const funds = await p.locator(".h-row [name=fund]").first().innerText();
  t("no made-up funds to choose from", !/Apex|Horizon|Zenith|Pinnacle/.test(funds), funds);
  await p.fill("#manualForm [name=name]", "Asha"); await p.click("#manualForm [type=submit]"); await p.waitForTimeout(400);
  t("a fund row left empty stops the scan", !(await p.evaluate(() => document.body.classList.contains("report-mode"))));
  await p.selectOption(".h-row [name=kind]", "fd"); await p.fill(".h-row [name=name]", "SBI FD"); await p.click("#manualForm [type=submit]"); await scanned(p);
  t("no made-up partner", /advisor desk/i.test(await p.innerText("#partnerCard")) && !/Priya|★/.test(await p.innerText("#partnerCard")));
  await t.fits("report"); await t.shot("report");
}]);
while (jobs.length) await Promise.all(jobs.splice(0, 4).map(j => visit(...j)));
await browser.close();
procs.forEach(p => p.kill());
fs.rmSync(tmp, { recursive: true, force: true });
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
