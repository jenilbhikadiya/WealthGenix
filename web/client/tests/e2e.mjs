// The Client app in a real browser, as a visitor uses it. Starts its own servers.
//   node client/tests/e2e.mjs [screenshot folder]     (from web/)
import { app, run, scanned, slowModel } from "../../shared/tests/browser.mjs";

const port = await app("client"), user = await app("client", "user");
const jobs = [];

jobs.push(["E-Wealth", { port }, async (p, t) => {
  await scanned(p); await t.fits("report"); t("the report opens without a login", await p.isHidden("#login"));
  await p.click("#againBtn"); await p.click("[data-tab=manual]"); await p.selectOption(".h-row [name=kind]", "fd"); await p.fill(".h-row [name=name]", "SBI FD");
  await p.fill(".h-row [name=invested]", "100000"); await p.fill(".h-row [name=value]", "120000"); await p.click("#manualForm [type=submit]"); // no years: optional
  await p.waitForFunction(() => document.body.classList.contains("report-mode") && /SBI FD/.test(document.querySelector("#holdTable").innerText), null, { timeout: 25000 }); t("an outside holding joins the NJ ones", (await p.locator("#holdTable tbody tr").count()) > 3);
}]);
for (const phone of [false, true]) jobs.push(["home" + (phone ? " phone" : ""), { port, phone }, async (p, t) => {
  await scanned(p); const first = await p.inputValue("#whoSelect");
  await p.click("#againBtn"); await p.waitForSelector("#ewHome", { state: "visible" }); await p.waitForTimeout(500); await t.fits("home"); await t.shot("home");
  t("the card has the client's numbers", /₹[\d,.]+/.test(await p.innerText("#ewHome")) && !/undefined|NaN/.test(await p.innerText("#ewHome")));
  t("the partner is the one in config.js", /Jenil Bhikadiya/.test(await p.innerText("#ewHome")) && /Jenil Bhikadiya/.test(await p.textContent("#partnerCard")) && !/Priya|★/.test(await p.textContent("#partnerCard")));
  t("nothing of the other apps", (await p.locator("#roleSelect, #partnerDesk, #login, #mfc").count()) === 0);
  await p.evaluate(() => window.ChatUI.open()); await p.fill("#chatInput", "Show my SIPs in a table"); await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.querySelectorAll("#chatLog .msg.bot").length >= 2 && document.querySelector("#chatLog").innerText.length > 80, null, { timeout: 20000 });
  t("the chat answers", !/not responding/.test(await p.innerText("#chatLog"))); await p.keyboard.press("Escape");
  if (phone) return; // the demo client is chosen on a computer
  const other = await p.evaluate(first => [...document.querySelector("#whoSelect").options].map(o => o.value).find(v => v !== first), first);
  await p.selectOption("#whoSelect", other); await scanned(p); t("another client can be opened in the demo", (await p.inputValue("#whoSelect")) === other);
}]);
jobs.push(["real clients", { port: user }, async (p, t) => {
  await p.waitForTimeout(1500); t("no demo client to choose", !(await p.isVisible("#whoSelect")));
}]);
jobs.push(["chats", { port }, async (p, t) => {
  await scanned(p); const m = await slowModel(p), ask = async q => { await p.fill("#chatInput", q); await p.keyboard.press("Enter"); }, said = q => p.waitForFunction(q => document.querySelector("#chatLog").innerText.includes("You asked: " + q), q);
  await p.evaluate(() => window.ChatUI.open()); await ask("My SIPs?"); await p.click("#chatNew"); await ask("My goal?"); await m.release("My goal?"); await said("My goal?"); await m.release("My SIPs?"); await p.click(".ct.unread .ct-name"); await said("My SIPs?"); t("two chats answer side by side", true);
  await p.reload(); await scanned(p); await p.evaluate(() => window.ChatUI.open()); await said("My SIPs?"); t("both are back after a reload", (await p.locator(".ct").count()) === 2 && (await p.locator("#chatLog .chat-note").count()) === 0);
  const other = await p.evaluate(() => { const s = document.querySelector("#whoSelect"); return [...s.options].map(o => o.value).find(v => v !== s.value); });
  await p.evaluate(v => { const s = document.querySelector("#whoSelect"); s.value = v; s.dispatchEvent(new Event("change")); }, other); await p.waitForTimeout(800); await scanned(p); await p.evaluate(() => window.ChatUI.open()); await p.click("#chatHistory"); await p.waitForSelector(".ch-empty");
  t("another client sees none of them", (await p.locator(".ch-list li").count()) === 0 && !/My SIPs/.test(await p.innerText("#chat")));
}]);
await run(jobs);
