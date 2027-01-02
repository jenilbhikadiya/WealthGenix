// The General app in a real browser, as a visitor uses it. Starts its own servers.
//   node general/tests/e2e.mjs [screenshot folder]     (from web/)
import path from "node:path";
import { SHOTS, WEB, about, app, freePort, run, scanned, slowModel, tmp, up } from "../../shared/tests/browser.mjs";

const mfc = await freePort();
await up(["shared/tests/mock_mfc.py", String(mfc), tmp], {}, `http://127.0.0.1:${mfc}/`);
// nj: test login and a stand-in MF Central. user: nothing set up, as on a new server.
const withMfc = { XRAY_MFC_ENV: "on", XRAY_DEMO_MOBILE: "9876543210", XRAY_DEMO_OTP: "1234", XRAY_MFC_BASE_URL: `http://127.0.0.1:${mfc}`, XRAY_MFC_PAGE_URL: `http://127.0.0.1:${mfc}`, XRAY_MFC_URL_KEY: "test/url+key/of-32-characters-00", XRAY_MFC_CLIENT_ID: "test-client", XRAY_MFC_CLIENT_SECRET: "test:secret+/=",
  XRAY_MFC_USERNAME: "test user", XRAY_MFC_PASSWORD: "p&ss=word", XRAY_MFC_ENCRYPTION_KEY: "test-key", XRAY_MFC_AES_IV: "0123456789abcdef",
  XRAY_MFC_PRIVATE_KEY_FILE: path.join(tmp, "private.njl"), XRAY_MFC_PUBLIC_KEY_FILE: path.join(tmp, "public.njl") };
const nj = await app("general", "nj", withMfc), user = await app("general", "user", { XRAY_DEMO_MOBILE: "", XRAY_SMS_URL: "" });

async function login(p) {
  await p.click(".hero-cta a");
  await p.fill("#loginMobile", "9876543210"); await p.click("#loginSend");
  await p.waitForSelector("#otpBoxes input"); await p.locator("#otpBoxes input").first().focus(); await p.keyboard.type("1234");
  await p.waitForSelector("#login", { state: "hidden" });
}
const jobs = [];
for (const phone of [false, true]) for (const lang of phone ? ["hi"] : ["en", "gu"]) jobs.push(["scan " + lang + (phone ? " phone" : ""), { port: nj, query: `?lang=${lang}`, phone }, async (p, t) => {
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
for (const phone of [false, true]) jobs.push(["MF Central" + (phone ? " phone" : ""), { port: nj, phone, query: phone ? "?lang=hi" : "" }, async (p, t) => {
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
jobs.push(["statement upload", { port: nj }, async (p, t) => {
  await login(p); await p.waitForSelector("#mfcSkip", { state: "visible" }); await p.click("#mfcSkip");
  await p.click("[data-tab=cas]"); await p.setInputFiles("#casFile", path.join(WEB, "shared/samples/sample-cas.pdf"));
  await p.fill("#casPass", "WRONG"); await p.click("#casRead"); await p.waitForSelector(".cas-err"); t("a wrong password is explained", true);
  await p.fill("#casPass", "ABCDE1234F"); await p.click("#casRead"); await p.waitForSelector("#casRun");
  t("the holdings are found", (await p.locator(".cas-r").count()) > 2);
  await p.click("#casRun"); await p.waitForSelector("#aboutModal", { state: "visible" });
  await p.fill("#aboutForm [name=age]", ""); await p.click("#aboutForm [type=submit]"); await p.waitForTimeout(300); t("no scan without an age and a goal", !(await p.evaluate(() => document.body.classList.contains("report-mode"))));
  await about(p, "#aboutForm"); await p.click("#aboutForm [type=submit]"); await scanned(p); t("a share with no buy date has no made-up yearly return", !/28\.1% a year/.test(await p.innerText("#report"))); t("the report opens", true);
}]);
jobs.push(["goal and chat", { port: nj }, async (p, t) => {
  await login(p); await p.waitForSelector("#mfcSkip", { state: "visible" }); await p.click("#mfcSkip");
  await p.click("[data-tab=goal]"); await p.click("#goalForm [type=submit]"); await p.waitForSelector("#goalResult", { state: "visible" });
  t("the goal plan has numbers", /₹[\d,.]+/.test(await p.innerText("#goalResult")));
  await p.evaluate(() => window.ChatUI.open()); await p.fill("#chatInput", "What is a SIP?"); await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.querySelectorAll("#chatLog .msg.bot").length >= 2 && document.querySelector("#chatLog").innerText.length > 80, null, { timeout: 20000 });
  t("the chat answers", !/not responding/.test(await p.innerText("#chatLog")));
}]);
for (const phone of [false, true]) jobs.push(["robot" + (phone ? " phone" : ""), { port: nj, phone }, async (p, t) => {
  const at = () => p.locator("#mascotBtn").boundingBox(), moving = () => p.evaluate(() => [...document.querySelectorAll(".mascot-fx")].flatMap(e => e.getAnimations()).filter(a => a.playState === "running").length);
  await p.waitForTimeout(2200); t("it is inside the screen after flying in", await p.evaluate(() => { const r = document.querySelector("#mascotBtn").getBoundingClientRect(); return r.width >= 60 && r.right <= innerWidth && r.bottom <= innerHeight; }));
  const from = await at(), x = from.x + 30, y = from.y + 30;
  await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x - 60, y - 60, { steps: 6 }); await p.mouse.move(60, y - 200, { steps: 12 });
  t("sparks follow it while it is dragged", (await moving()) > 2); await p.mouse.up(); await p.waitForTimeout(2200);
  t("it lands on the nearest edge", (await at()).x < 40 && (await p.getAttribute("#mascot", "data-side")) === "left"); t("nothing is drawn while it rests", (await moving()) === 0);
  await t.fits("the page with the robot"); await p.reload(); await p.waitForTimeout(2200); t("its place is remembered", (await at()).x < 40);
  await p.click("#mascotBtn"); await p.waitForSelector("#chatInput", { state: "visible" }); t("a tap opens the chat", true);
  await p.emulateMedia({ reducedMotion: "reduce" }); await p.reload(); await p.waitForTimeout(700); t("it stays still for people who turned motion off", (await p.evaluate(() => document.querySelector(".mascot").getAnimations({ subtree: true }).filter(a => a.playState === "running").length)) === 0 && (await moving()) === 0);
}]);
// Several chats: each answers on its own, and all are in the history after a reload.
for (const phone of [false, true]) jobs.push(["chats" + (phone ? " phone" : ""), { port: phone ? user : nj, phone, query: phone ? "?lang=gu" : "" }, async (p, t) => {
  const m = await slowModel(p), log = () => p.innerText("#chatLog"), ask = async q => { await p.fill("#chatInput", q); await p.keyboard.press("Enter"); };
  const open = async () => { await p.waitForFunction(() => window.ChatUI && document.querySelector("#mascotBtn")); await p.evaluate(() => window.ChatUI.open()); await p.waitForTimeout(400); };
  await open(); await ask("What is NAV?"); await p.waitForSelector("#chatLog .think");
  t("one chat has no tabs", await p.isHidden(".chat-tabs"));
  await p.click("#chatNew"); t("+ opens an empty chat", !/NAV/.test(await log()) && (await p.locator(".ct").count()) === 2);
  t("the first one is still answering", (await p.locator(".ct.busy").count()) === 1); await p.click("#chatNew"); t("an empty chat is not opened twice", (await p.locator(".ct").count()) === 2);
  await ask("What is an ELSS?"); await m.release("What is an ELSS?"); await p.waitForFunction(() => /You asked: What is an ELSS/.test(document.querySelector("#chatLog").innerText));
  t("the second answers while the first waits", (await p.locator(".ct.busy").count()) === 1);
  await m.release("What is NAV?"); await p.waitForSelector(".ct.unread"); t("the first answer stays in its own chat", !/NAV/.test(await log())); await t.shot("unread");
  await p.click(".ct.unread .ct-name"); t("and is there when it is opened", /You asked: What is NAV/.test(await log()) && !/ELSS/.test(await log()) && (await p.locator(".ct.unread").count()) === 0);
  await ask("And for debt funds?"); await m.release("And for debt funds?"); await p.waitForFunction(() => /You asked: And for/.test(document.querySelector("#chatLog").innerText));
  const sent = JSON.stringify(m.seen[m.seen.length - 1].body.messages); t("a follow-up takes its own chat along, and only that", /NAV/.test(sent) && !/ELSS/.test(sent), sent);
  for (const q of ["one", "two", "three"]) { await p.click("#chatNew"); await ask(q); } await p.click("#chatNew"); await ask("four"); await p.waitForSelector("#chatLog .chat-note");
  t("the fourth answer at once waits its turn", m.seen.filter(x => x.q === "four").length === 0); await m.release("one"); await m.release("four"); await p.waitForFunction(() => /You asked: four/.test(document.querySelector("#chatLog").innerText)); t("and then starts", true);
  await p.click("#chatHistory"); await p.waitForSelector(".ch-list li"); t("the history has every chat", (await p.locator(".ch-list li").count()) === 6, String(await p.locator(".ch-list li").count())); await t.fits("the history"); await t.shot("history");
  await p.reload(); await open(); await p.waitForFunction(() => /You asked: four/.test(document.querySelector("#chatLog").innerText)); t("a reload brings the open chats back", (await p.locator(".ct").count()) === 6);
  await p.locator(".ct-name", { hasText: "two" }).click(); t("a question cut off by the reload can be asked again", await p.isVisible("#chatLog .retry"));
  await p.click("#chatLog .retry"); await m.release("two"); await p.waitForFunction(() => /You asked: two/.test(document.querySelector("#chatLog").innerText)); t("and is asked once", (await p.locator("#chatLog .msg.me").count()) === 1);
  await p.click(".ct.on .ct-x"); await p.click("#chatHistory"); await p.locator(".ch-open", { hasText: "two" }).click(); t("a closed chat opens from the history", /You asked: two/.test(await log()));
  await p.click("#chatHistory"); const del = p.locator(".ch-list li", { hasText: "NAV" }).locator(".ch-del"); await del.click(); await del.click(); await p.waitForFunction(() => document.querySelectorAll(".ch-list li").length === 5); t("a chat can be deleted", !/NAV/.test(await p.evaluate(() => JSON.stringify(localStorage))));
  if (phone) return;
  await p.keyboard.press("Escape"); t("Escape closes the history first", await p.isVisible("#chatInput")); await p.click("#chatClose"); await p.waitForTimeout(400);
  await login(p); await p.click("#mfcSkip"); await p.waitForFunction(() => !Object.keys(localStorage).some(k => k.startsWith("wg_chat_"))); await p.reload(); await open(); await p.click("#chatHistory"); await p.waitForSelector(".ch-list li");
  t("after the login the chats are in the account", (await p.locator(".ch-list li", { hasText: "ELSS" }).count()) >= 1 && (await p.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith("wg_chat_")))));
  await p.keyboard.press("Escape"); await p.click("#chatClose"); await p.waitForTimeout(400); await p.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await p.click("#acctBtn"); await p.click("#acctLogout"); await p.waitForSelector("#acctWrap", { state: "hidden" }); await open(); await p.click("#chatHistory"); await p.waitForSelector(".ch-empty");
  t("nothing is left after the logout", (await p.locator(".ch-list li").count()) === 0 && !/You asked/.test(await p.textContent("#chat")));
}]);
jobs.push(["real visitors", { port: user, query: "?demo=1&api=http://127.0.0.1:9", phone: true }, async (p, t) => {
  t("no switch to another role", (await p.locator("#roleSelect").count()) === 0);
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
await run(jobs);
