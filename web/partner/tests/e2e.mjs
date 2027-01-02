// The Partner app in a real browser, as a visitor uses it. Starts its own servers.
//   node partner/tests/e2e.mjs [screenshot folder]     (from web/)
import { app, run, slowModel } from "../../shared/tests/browser.mjs";

const port = await app("partner");
const jobs = [];

for (const phone of [false, true]) jobs.push(["partner desk" + (phone ? " phone" : ""), { port, phone }, async (p, t) => {
  await p.waitForSelector("#pdList > *"); t("clients are listed", (await p.locator("#pdList > *").count()) > 1); await t.fits("desk"); await t.shot("desk");
  t("the partner is the one in config.js", /Jenil/.test(await p.innerText("#pdHello")) && /82384 25832/.test(await p.innerText("#pdMeta")) && !/Priya|ARN-0000/.test(await p.innerText("body")), await p.innerText("#pdMeta"));
  t("nothing of the other apps", (await p.locator("#roleSelect, #scan, #login, #mfc, #report").count()) === 0);
  await p.locator("#pdList > *").first().click(); await p.waitForSelector(".pd-hero-card"); await t.fits("a client");
  t("the client's page has numbers", /₹[\d,.]+/.test(await p.innerText(".pd-hero-card")) && !/undefined|NaN/.test(await p.innerText("#partnerDesk")));
  await p.evaluate(() => window.PartnerDesk.openCopilot(true)); await p.fill("#pdChatInput", "How is my book doing?"); await p.keyboard.press("Enter");
  await p.waitForFunction(() => document.querySelectorAll("#pdChatLog .msg.bot").length >= 2 && !document.querySelector("#pdChatLog .think-card"), null, { timeout: 20000 });
  t("the copilot answers", !/not responding/.test(await p.innerText("#pdChatLog"))); await t.shot("copilot");
}]);
// Chats belong to the client they were started on: another client never shows them.
for (const phone of [false, true]) jobs.push(["chats per client" + (phone ? " phone" : ""), { port, phone }, async (p, t) => {
  const m = await slowModel(p), log = () => p.innerText("#pdChatLog"), tag = phone ? "P" : "D", A = `SIPs of the first ${tag}?`, A2 = `Goal of the first ${tag}?`, B = `SIPs of the second ${tag}?`, W = `Whole book ${tag}?`;
  const ask = async q => { await p.fill("#pdChatInput", q); await p.keyboard.press("Enter"); }, said = q => p.waitForFunction(q => document.querySelector("#pdChatLog").innerText.includes("You asked: " + q), q);
  const client = async k => { const n = k + (phone ? 3 : 1); // the jobs share one partner; the first client is the desk job's
    await p.evaluate(n => document.querySelectorAll("#pdList > *")[n].click(), n); await p.waitForFunction(n => document.querySelectorAll("#pdList > *")[n].classList.contains("on") && document.querySelector(".pd-hero-card h3"), n); await p.waitForTimeout(200); };
  await p.waitForSelector("#pdList > *"); await client(0); await p.evaluate(() => window.PartnerDesk.openCopilot(true)); await p.waitForTimeout(600);
  await ask(A); await p.click("#pdChatNew"); await ask(A2); await m.release(A2); await said(A2); t("two chats about one client", (await p.locator(".ct").count()) === 2); await t.shot("two");
  await client(1); t("the second client starts with no chat", !/first/.test(await p.innerText("#pdChat")) && await p.isHidden(".chat-tabs"), await p.innerText("#pdChat"));
  await p.click("#pdChatHistory"); await p.waitForSelector(".ch-empty"); await t.shot("other-client"); t("nor one in the history", (await p.locator(".ch-list li").count()) === 0); await p.click("#pdChatHistory");
  await ask(B); await m.release(A); await p.waitForFunction(() => /New answer in your chat about/.test(document.querySelector("#toast").textContent)); t("an answer for the first client does not land here", !/first/.test(await log()));
  await m.release(B); await said(B); const b = m.seen.find(x => x.q === B).body; t("the AI gets nothing of the first client", b.messages.length === 1 && b.clientId !== m.seen[0].body.clientId, JSON.stringify(b));
  await p.evaluate(() => document.querySelector("#pdBook").click()); await p.waitForTimeout(300); t("the whole book has its own chats", !/first|second/.test(await log())); await ask(W); await m.release(W); await said(W);
  await client(0); t("the first client's chats are back", (await p.locator(".ct").count()) === 2 && /first/.test(await log()));
  await p.click("#pdChatHistory"); await p.waitForSelector(".ch-list li"); t("the history is this client's", (await p.locator(".ch-list li").count()) === 2 && !/second|Whole book [PD]/.test(await p.innerText(".chat-history"))); await t.shot("history"); await t.fits("the history");
  await p.reload(); await p.waitForSelector("#pdList > *"); await client(1); await p.evaluate(() => window.PartnerDesk.openCopilot(true)); await said(B); t("after a reload each client has their own again", !/first/.test(await p.innerText("#pdChat")));
}]);
await run(jobs);
