// Question length limit in the chat boxes, in a real browser.
//   cd web && node shared/tests/charlimit-e2e.mjs [screenshot-dir]
// jenil 2026-12-21: "user should not be able to enter anything above that limit".
// Typing stops at 500 characters, a counter shows from 400, a long paste says
// the end was left out, and a chip or spoken question is clipped too.
import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import net from "net";
import assert from "assert";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SHOTS = process.argv[2] || null;
const MAX = 500;
const freePort = () => new Promise(res => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function up(url) { for (let i = 0; i < 80; i++) { try { await fetch(url); return; } catch (_) { await sleep(100); } } throw new Error("not up: " + url); }

let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e && e.stack || e).toString().split("\n").slice(0, 4).join("\n     ")); }
}

(async () => {
  const [port, partnerPort, lp] = [await freePort(), await freePort(), await freePort()];
  const llm = spawn("python3", ["shared/tests/mock_llm.py", String(lp), "ok"], { cwd: WEB, stdio: "ignore",
    env: { ...process.env, MOCK_REPLY_JSON: JSON.stringify({ en: "A short answer.", hi: "छोटा जवाब।", gu: "ટૂંકો જવાબ." }) } });
  const srvs = [["general", port], ["partner", partnerPort]].map(([app, p]) => spawn("python3", [app + "/start.py", "--port", String(p)], { cwd: WEB, stdio: "ignore",
    env: { ...process.env, XRAY_LLM_BASE_URL: `http://127.0.0.1:${lp}/v1`, XRAY_LLM_MODEL: "mock", XRAY_SEARCH_PROVIDER: "", XRAY_TOP_WARM: "0", XRAY_MFC_ENV: "off", XRAY_LIVE_DATA: "0", XRAY_CHAT_LOG: "0", XRAY_STT_URL: "", XRAY_TTS_URL: "" } }));
  for (const p of [port, partnerPort]) await up(`http://127.0.0.1:${p}/api/health`);
  const browser = await chromium.launch();
  const sent = [];
  async function page(url, mobile) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1,
      permissions: ["clipboard-read", "clipboard-write"] });
    const p = await ctx.newPage();
    p.on("request", r => { if (/\/api\/(chat|nj\/ask)$/.test(r.url())) sent.push(JSON.parse(r.postData() || "{}")); });
    await p.goto(url, { waitUntil: "load" });
    await p.waitForFunction(() => window.XRayAI && window.XRayAI.status.checked, null, { timeout: 15000 }).catch(() => {});
    return p;
  }
  const shot = async (p, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, name + ".jpg"), type: "jpeg", quality: 86 }); } };
  const lastQuestion = () => { const m = sent.at(-1).messages.filter(x => x.role === "user").at(-1); return m.content; };

  for (const [name, at, box, form, open] of [
    ["General chat", port, "#chatInput", "#chatForm", p => p.evaluate(() => window.ChatUI.open())],
    ["Partner copilot", partnerPort, "#pdChatInput", "#pdChatForm",
      async p => { await p.waitForFunction(() => window.PartnerDesk && document.querySelector("#pdChatForm + .chat-limit"), null, { timeout: 15000 }); await p.evaluate(() => window.PartnerDesk.openCopilot(true)); }],
  ]) {
    await check(name + ": typing stops at the limit, counter, paste note", async () => {
      const p = await page(`http://127.0.0.1:${at}/?lang=en`);
      await open(p);
      await p.waitForSelector(box + ":visible");
      const note = form + " + .chat-limit";
      await p.fill(box, "a".repeat(300));
      assert.ok(await p.locator(note).isHidden(), "no counter at 300");
      await p.click(box); await p.keyboard.press("End");
      await p.keyboard.type("b".repeat(220), { delay: 0 });
      assert.strictEqual((await p.inputValue(box)).length, MAX, "typing stops at the limit");
      assert.strictEqual(await p.textContent(note), `${MAX} / ${MAX}`);
      assert.ok(await p.locator(note + ".full").isVisible());
      if (name === "General chat") await shot(p, "limit-counter");
      // A long paste: cut, and said so.
      await p.fill(box, "");
      await p.evaluate(([b, n]) => {
        const el = document.querySelector(b), dt = new DataTransfer(); dt.setData("text/plain", "c".repeat(n));
        el.focus(); el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      }, [box, 900]);
      await p.keyboard.insertText("c".repeat(900)); // the browser applies maxlength to inserted text
      await sleep(50);
      assert.ok((await p.inputValue(box)).length <= MAX);
      assert.match(await p.textContent(note), /up to 500 characters/);
      if (name === "General chat") await shot(p, "limit-paste");
      // Sending: the question that leaves the browser is within the limit.
      await p.fill(box, "d".repeat(MAX));
      await p.press(box, "Enter");
      await p.waitForFunction(n => n > 0, sent.length, { timeout: 8000 }).catch(() => {});
      await sleep(800);
      assert.ok(lastQuestion().length <= MAX + 0, "sent " + lastQuestion().length);
      assert.ok(await p.locator(note).isHidden(), "counter cleared after send");
      await p.context().close();
    });
  }

  await check("A question from code (chip / voice) is clipped too", async () => {
    const p = await page(`http://127.0.0.1:${port}/?lang=en`);
    await p.evaluate(() => window.ChatUI.open());
    const before = sent.length;
    await p.evaluate(() => window.ChatUI.ask("e".repeat(2000)));
    for (let i = 0; i < 40 && sent.length === before; i++) await sleep(100);
    assert.ok(sent.length > before, "question sent");
    assert.strictEqual(lastQuestion().length, MAX);
    await p.context().close();
  });

  await check("Mobile: counter fits in the chat sheet", async () => {
    const p = await page(`http://127.0.0.1:${port}/?lang=hi`, true);
    await p.evaluate(() => window.ChatUI.open());
    await p.waitForSelector("#chatInput:visible");
    await p.fill("#chatInput", "f".repeat(450));
    await p.dispatchEvent("#chatInput", "input");
    const box = await p.locator("#chatForm + .chat-limit").boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
    await shot(p, "limit-mobile");
    await p.context().close();
  });

  await browser.close(); srvs.forEach(s => s.kill()); llm.kill();
  console.log(failed ? `${failed} check(s) failed` : "all limit checks passed");
  process.exit(failed ? 1 : 0);
})();
