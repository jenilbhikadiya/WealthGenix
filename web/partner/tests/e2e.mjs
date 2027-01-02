// The Partner app in a real browser, as a visitor uses it. Starts its own servers.
//   node partner/tests/e2e.mjs [screenshot folder]     (from web/)
import { app, run } from "../../shared/tests/browser.mjs";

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
await run(jobs);
