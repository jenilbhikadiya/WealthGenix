// Voice bot end to end in a real browser (Chromium with a fake microphone).
//   cd web && node shared/tests/voice-e2e.mjs [screenshot-dir]
// Starts the mock model (tests/mock_llm.py), the mock speech server
// (mock_voice.py) and the three apps, then for the General, E-Wealth and
// Partner chats: tap the mic, "speak" (a recorded sound plays into the fake
// mic), the question goes through the normal chat, the answer is read out by
// the speech server, and the bot listens again. Also: Hindi and Gujarati,
// typing takes over from voice, and what happens without a speech server.
import { spawn } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import net from "net";
import assert from "assert";
import { fileURLToPath } from "url";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SHOTS = process.argv[2] || null;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "voice-e2e-"));
const procs = [];
const freePort = () => new Promise(res => { const s = net.createServer(); s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function up(url) { for (let i = 0; i < 80; i++) { try { await fetch(url); return; } catch (_) { await sleep(100); } } throw new Error("not up: " + url); }
function run(args, env) { const p = spawn("python3", args, { cwd: WEB, env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "ignore"] }); procs.push(p); return p; }

// A spoken-sounding clip: quiet, 1.6 s of voice-like sound, then quiet.
function speechWav(file) {
  const r = 16000, n = Math.round(5.5 * r), data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / r;
    let v = (Math.random() - 0.5) * 0.002;
    if (t > 0.8 && t < 2.4) v = (0.5 + 0.5 * Math.sin(2 * Math.PI * 4 * t)) * (0.35 * Math.sin(2 * Math.PI * 180 * t) + 0.2 * Math.sin(2 * Math.PI * 420 * t) + 0.1 * (Math.random() - 0.5));
    data.writeInt16LE(Math.round(v * 26000), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8); h.write("fmt ", 12); h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(r, 24); h.writeUInt32LE(r * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}

const REPLIES = {
  en: "A **SIP** (Systematic Investment Plan) puts a fixed amount into a mutual fund every month.\n\n| What happens | Why it helps |\n|---|---|\n| Same amount every month | Builds the habit |\n| More units when prices fall | Averages your cost |\n\n- Start with an amount you can keep up.\n- Raise it by about 10% every year.\n\nSources (web): https://www.amfiindia.com/investor",
  hi: "**SIP** (सिस्टमैटिक इन्वेस्टमेंट प्लान) में आप हर महीने एक तय रकम म्यूचुअल फंड में लगाते हैं।\n\n- बाज़ार गिरने पर आपको ज़्यादा यूनिट मिलती हैं।\n- हर साल SIP लगभग 10% बढ़ाएँ।",
  gu: "**SIP** (સિસ્ટમેટિક ઇન્વેસ્ટમેન્ટ પ્લાન)માં તમે દર મહિને નક્કી રકમ મ્યુચ્યુઅલ ફંડમાં રોકો છો.\n\n- બજાર ઘટે ત્યારે વધુ યુનિટ મળે છે.\n- દર વર્ષે SIP લગભગ 10% વધારો.",
  stopped: "**2 clients** stopped a SIP in the last 90 days.\n\n- Call them this week and ask whether the goal or the budget changed.\n- Offer a smaller SIP instead of none.",
  "my sips": "You have **3 active SIPs** adding up to ₹15,000 a month. All of them ran on time this month.",
};

let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log("ok   " + name); }
  catch (e) { failed++; console.log("FAIL " + name + "\n     " + (e && e.stack || e).toString().split("\n").slice(0, 4).join("\n     ")); }
}

(async () => {
  const wav = path.join(tmp, "speech.wav"); speechWav(wav);
  const voiceLog = path.join(tmp, "voice.jsonl"), sttFile = path.join(tmp, "heard.txt");
  const [lp, vp, sp, sp2, spClient, spPartner] = await Promise.all([1, 2, 3, 4, 5, 6].map(freePort));
  run(["shared/tests/mock_llm.py", String(lp), "ok"], { MOCK_REPLY_JSON: JSON.stringify(REPLIES) });
  run(["shared/tests/mock_voice.py", String(vp)], { MOCK_LOG: voiceLog, MOCK_STT_FILE: sttFile });
  const common = { XRAY_LLM_BASE_URL: `http://127.0.0.1:${lp}/v1`, XRAY_LLM_MODEL: "mock", XRAY_TOP_WARM: "0", XRAY_MFC_ENV: "off", XRAY_LIVE_DATA: "0", XRAY_CHAT_LOG: "0", XRAY_SEARCH_PROVIDER: "" };
  for (const [app, port] of [["general", sp], ["client", spClient], ["partner", spPartner]])
    run([app + "/start.py", "--port", String(port)], { ...common, XRAY_STT_URL: `http://127.0.0.1:${vp}/v1`, XRAY_TTS_URL: `http://127.0.0.1:${vp}/v1`, XRAY_TTS_VOICE_HI: "hi-voice" });
  run(["general/start.py", "--port", String(sp2)], { ...common, XRAY_STT_URL: "", XRAY_TTS_URL: "", XRAY_VOICE_BROWSER_CLOUD: "0" });
  await Promise.all([...[sp, sp2, spClient, spPartner].map(p => up(`http://127.0.0.1:${p}/api/health`)), up(`http://127.0.0.1:${vp}/`).catch(() => {})]);

  const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream",
    `--use-file-for-fake-audio-capture=${wav}`, "--autoplay-policy=no-user-gesture-required"] });
  const ttsLog = () => (fs.existsSync(voiceLog) ? fs.readFileSync(voiceLog, "utf8").trim().split("\n").filter(Boolean).map(JSON.parse) : []);
  const shot = async (page, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + ".jpg"), type: "jpeg", quality: 86 }); } };
  async function newPage(url, { mobile = false, theme, stubSR } = {}) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 860 }, deviceScaleFactor: SHOTS ? 2 : 1,
      permissions: ["microphone"], colorScheme: theme || "dark" });
    // Headless Chromium here has no speech service (starting it crashes the
    // tab), so browser recognition is stubbed where a check needs it.
    if (stubSR) await ctx.addInitScript(s => {
      class FakeSR { static async available() { return s; } static async install() { return true; } start() {} stop() {} abort() {} }
      window.SpeechRecognition = window.webkitSpeechRecognition = FakeSR;
    }, stubSR);
    const page = await ctx.newPage();
    page.on("pageerror", e => console.log("     page error:", e.message));
    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(() => window.XRayAI && window.XRayAI.status.checked, null, { timeout: 15000 }).catch(() => {});
    return page;
  }
  const barState = (page, form) => page.evaluate(f => { const b = document.querySelector(f).previousElementSibling; return b && b.classList.contains("voice-bar") && !b.hidden ? b.dataset.state : "hidden"; }, form);
  const waitBar = (page, form, state, ms = 15000) => page.waitForFunction(([f, s]) => { const b = document.querySelector(f).previousElementSibling; return b && !b.hidden && b.dataset.state === s; }, [form, state], { timeout: ms });

  // One voice round: tap mic, hear the question, answer read out, listening again.
  async function round(page, form, logSel, want, { shots = [], heard } = {}) {
    fs.writeFileSync(sttFile, heard || "");
    const before = ttsLog().length;
    await page.click(form + " .chat-mic");
    await waitBar(page, form, "listening", 5000);
    if (shots[0]) { await sleep(900); await shot(page, shots[0]); }
    await page.waitForFunction(([sel, w]) => [...document.querySelectorAll(sel + " .msg.bot")].some(m => m.textContent.includes(w)), [logSel, want], { timeout: 30000 });
    await waitBar(page, form, "speaking", 10000);
    if (shots[1]) await shot(page, shots[1]);
    await waitBar(page, form, "listening", 15000); // read out, then listens again
    const log = ttsLog().slice(before);
    const stt = log.find(x => x.path.endsWith("/transcriptions")), tts = log.find(x => x.path.endsWith("/speech"));
    assert.ok(stt, "question sent to the speech server");
    // Auto-detect (2026-12-21): Whisper is not told the site's language, it says which one it heard.
    assert.strictEqual(stt.fields.language, undefined);
    assert.strictEqual(stt.fields.response_format, "verbose_json");
    assert.ok(stt.fields.file.bytes > 1000, "audio recorded: " + stt.fields.file.bytes);
    assert.ok(tts, "answer read by the speech server");
    await page.click(form + " .chat-mic"); // end the conversation
    await page.waitForFunction(f => document.querySelector(f).previousElementSibling.hidden, form, { timeout: 5000 });
    return tts.input;
  }

  const G = `http://127.0.0.1:${sp}/`;
  await check("General chat: speak, answer read out, listens again", async () => {
    const page = await newPage(G + "?lang=en");
    await page.evaluate(() => window.ChatUI.open());
    await page.waitForSelector("#chatForm .chat-mic:not([hidden])", { timeout: 8000 });
    const spoken = await round(page, "#chatForm", "#chatLog", "Systematic Investment Plan", { shots: ["general-listening", "general-speaking"] });
    assert.ok(page.url());
    const q = await page.$$eval("#chatLog .msg.me", ms => ms.map(m => m.textContent));
    assert.deepStrictEqual(q.slice(-1), ["What is a SIP?"], "spoken question shown as the visitor's message");
    // Read without markdown, table rules or links.
    assert.ok(!/[*|#]|https?:|---/.test(spoken), "clean speech: " + spoken);
    assert.ok(spoken.includes("Same amount every month, Builds the habit."), spoken);
    assert.ok(spoken.startsWith("A SIP (Systematic Investment Plan) puts"), spoken);
    await page.context().close();
  });

  await check("Hindi and Gujarati: asked and read in the visitor's language", async () => {
    for (const [lg, want] of [["hi", "सिस्टमैटिक"], ["gu", "સિસ્ટમેટિક"]]) {
      const page = await newPage(G + `?lang=${lg}`, { theme: lg === "hi" ? "light" : "dark" });
      await page.evaluate(() => window.ChatUI.open());
      await page.waitForSelector("#chatForm .chat-mic:not([hidden])");
      const spoken = await round(page, "#chatForm", "#chatLog", want, { heard: lg === "hi" ? "SIP क्या है?" : "SIP શું છે?", shots: lg === "hi" ? [null, "general-hindi-speaking"] : [null, "general-gujarati-speaking"] });
      assert.ok(spoken.includes(want), spoken);
      const label = await page.getAttribute("#chatForm .chat-mic", "aria-label");
      assert.notStrictEqual(label, "Talk to WealthGenix", "mic label translated");
      await page.context().close();
    }
    const tts = ttsLog().filter(x => x.path.endsWith("/speech"));
    assert.ok(tts.some(x => /सिस्टमैटिक/.test(x.input)) && tts.some(x => /સિસ્ટમેટિક/.test(x.input)));
  });

  await check("Auto-detect: Hindi spoken on the English site is answered and read in Hindi", async () => {
    const page = await newPage(G + "?lang=en");
    await page.evaluate(() => window.ChatUI.open());
    await page.waitForSelector("#chatForm .chat-mic:not([hidden])");
    const before = ttsLog().length;
    const spoken = await round(page, "#chatForm", "#chatLog", "सिस्टमैटिक", { heard: "SIP क्या है?" });
    assert.ok(spoken.includes("सिस्टमैटिक"), spoken);
    const tts = ttsLog().slice(before).find(x => x.path.endsWith("/speech"));
    assert.strictEqual(tts.voice, "hi-voice", "read with the Hindi voice");
    // Typed questions afterwards follow the site's language again.
    assert.strictEqual(await page.evaluate(() => window.XRayVoice.askLang()), null);
    await page.context().close();
  });

  await check("E-Wealth client chat by voice", async () => {
    const page = await newPage(`http://127.0.0.1:${spClient}/?lang=en`);
    await page.evaluate(() => window.ChatUI.open());
    await page.waitForSelector("#chatForm .chat-mic:not([hidden])");
    const spoken = await round(page, "#chatForm", "#chatLog", "3 active SIPs", { heard: "Show my SIPs", shots: [null, "ewealth-speaking"] });
    assert.ok(spoken.includes("You have 3 active SIPs"), spoken);
    await page.context().close();
  });

  await check("Partner copilot by voice", async () => {
    const page = await newPage(`http://127.0.0.1:${spPartner}/?lang=en`);
    await page.waitForFunction(() => window.PartnerDesk && document.querySelector("#pdChatForm .chat-mic"), null, { timeout: 15000 });
    await page.evaluate(() => window.PartnerDesk.openCopilot(true));
    await page.waitForSelector("#pdChatForm .chat-mic:not([hidden])");
    const spoken = await round(page, "#pdChatForm", "#pdChatLog", "stopped a SIP", { heard: "Which clients have stopped SIPs?", shots: [null, "partner-speaking"] });
    assert.ok(spoken.startsWith("2 clients stopped a SIP"), spoken);
    await page.context().close();
  });

  await check("Typing a question takes over from voice", async () => {
    const page = await newPage(G + "?lang=en");
    await page.evaluate(() => window.ChatUI.open());
    await page.waitForSelector("#chatForm .chat-mic:not([hidden])");
    await page.click("#chatForm .chat-mic");
    await waitBar(page, "#chatForm", "listening", 5000);
    await page.fill("#chatInput", "What is an index fund?");
    assert.strictEqual(await barState(page, "#chatForm"), "hidden");
    assert.strictEqual(await page.getAttribute("#chatForm .chat-mic", "aria-pressed"), "false");
    await page.context().close();
  });

  await check("Mobile: voice in the chat sheet", async () => {
    const page = await newPage(G + "?lang=en", { mobile: true, theme: "light" });
    await page.evaluate(() => window.ChatUI.open());
    await page.waitForSelector("#chatForm .chat-mic:not([hidden])");
    await round(page, "#chatForm", "#chatLog", "Systematic Investment Plan", { shots: ["mobile-listening", "mobile-speaking"] });
    await page.context().close();
  });

  await check("No speech server, cloud speech off: mic only with on-device recognition", async () => {
    const S2 = `http://127.0.0.1:${sp2}/?lang=en`;
    let page = await newPage(S2, { stubSR: "unavailable" });
    await page.evaluate(() => window.ChatUI.open());
    await sleep(1200);
    assert.strictEqual(await page.evaluate(() => window.XRayVoice._engines.listenEngine("en")), null);
    await page.click("#chatForm .chat-mic");
    await page.waitForFunction(() => /not available in this browser/.test(document.querySelector("#chatForm").previousElementSibling.textContent), null, { timeout: 5000 });
    await shot(page, "no-voice-engine");
    assert.strictEqual(await page.evaluate(() => window.XRayVoice._engines.speakEngine("gu")), null, "no on-device Gujarati voice here");
    await page.context().close();
    page = await newPage(S2, { stubSR: "available" });
    await page.evaluate(() => window.ChatUI.open());
    await page.waitForSelector("#chatForm .chat-mic:not([hidden])");
    assert.strictEqual(await page.evaluate(() => window.XRayVoice._engines.listenEngine("hi")), "local");
    await page.context().close();
  });

  await check("Never a cloud voice for answers", async () => {
    const page = await newPage(`http://127.0.0.1:${sp2}/?lang=hi`, { stubSR: "unavailable" });
    const r = await page.evaluate(() => {
      const fake = [{ name: "Google हिन्दी", lang: "hi-IN", localService: false }, { name: "Local English", lang: "en-IN", localService: true }];
      speechSynthesis.getVoices = () => fake;
      const E = window.XRayVoice._engines;
      return [E.localVoice("hi"), E.localVoice("en") && E.localVoice("en").name];
    });
    assert.deepStrictEqual(r, [null, "Local English"]);
    await page.context().close();
  });

  await check("Speech text: tables, lists, links and long answers", async () => {
    const page = await newPage(G + "?lang=en");
    const out = await page.evaluate(() => {
      const S = window.XRayVoice.spokenText;
      return [S("## Steps\n1. Open the app\n2) Pick a fund\n\n**Done** 🎉 see [AMFI](https://amfiindia.com)."),
        S("Long. ".repeat(400)), S("Long. ".repeat(400), "hi"), S("| A | B |\n|:--|--:|\n| 1 | 2 |")];
    });
    assert.strictEqual(out[0], "Steps. 1. Open the app. 2. Pick a fund. Done see AMFI.");
    assert.ok(out[1].length < 960 && out[1].endsWith("The full answer is on your screen."), out[1].slice(-60));
    assert.ok(out[2].endsWith("पूरा जवाब आपकी स्क्रीन पर है।"));
    assert.strictEqual(out[3], "A, B. 1, 2.");
    await page.context().close();
  });

  await browser.close();
  procs.forEach(p => p.kill());
  console.log(failed ? `${failed} voice check(s) failed` : "all voice checks passed");
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); procs.forEach(p => p.kill()); process.exit(1); });
