/* ==========================================================================
   NJ WealthGenix — voice bot for the chats (General, E-Wealth, Partner)
   A microphone button in each chat. Tap it and speak: the words become the
   question, the question goes through the same chat as a typed one (the
   same AI model, tools and rules), and the answer is read out. Then the bot
   listens again, so a conversation runs hands-free until the visitor taps
   the mic, types, or stays quiet for a while.

   Who hears what (privacy):
   - Listening: NJ's own speech server when set up (server.py XRAY_STT_URL);
     else the browser's on-device recognition (Chrome processLocally); else
     the browser's speech service, which in Chrome sends the audio of the
     question to Google. Only the spoken question, never a portfolio.
     The server can switch that last one off (XRAY_VOICE_BROWSER_CLOUD=0).
   - Speaking: NJ's own speech server (XRAY_TTS_URL), else only voices that
     run on the device (speechSynthesis voices with localService). Answers can
     hold portfolio figures, so a cloud voice is never used.
   ========================================================================== */
(function (root) {
  "use strict";
  const L = () => root.I18N, t = s => (L() ? L().t(s) : s);
  const LOCALE = { en: "en-IN", hi: "hi-IN", gu: "gu-IN" };
  const lang = () => (L() && LOCALE[L().lang] ? L().lang : "en");
  const SR = root.SpeechRecognition || root.webkitSpeechRecognition;
  const QUIET_MS = 8000;   // nobody spoke: the conversation pauses
  const MAX_SPEECH = 20000; // longest question we record
  const SPOKEN_MAX = 900;  // characters read out; the rest stays on screen

  let cfg = null, cfgP = null;
  function config() {
    if (cfg) return Promise.resolve(cfg);
    if (!cfgP) cfgP = fetch("api/voice", { cache: "no-store" }).then(r => (r.ok ? r.json() : {})).catch(() => ({}))
      .then(j => (cfg = { stt: !!j.stt, tts: !!j.tts, browserCloud: j.browserCloud !== false, autoLang: !!j.autoLang }));
    return cfgP;
  }
  const secure = () => root.isSecureContext !== false;
  const canRecord = () => secure() && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && root.MediaRecorder;

  // ------------------------------------------------------------ listening
  // Which engine listens in this language: "server", "local" (on-device
  // browser), "cloud" (browser speech service) or null.
  const localCache = {};
  async function localSR(lg) {
    if (!SR || typeof SR.available !== "function") return "unavailable";
    if (localCache[lg]) return localCache[lg];
    try {
      const s = await SR.available({ langs: [LOCALE[lg]], processLocally: true });
      if (s === "downloadable" && typeof SR.install === "function") SR.install({ langs: [LOCALE[lg]], processLocally: true }).catch(() => {});
      return (localCache[lg] = s);
    } catch (_) { return (localCache[lg] = "unavailable"); }
  }
  async function listenEngine(lg) {
    const c = await config();
    if (c.stt && canRecord()) return "server";
    if (SR && secure()) {
      if ((await localSR(lg)) === "available") return "local";
      if (c.browserCloud) return "cloud";
    }
    return null;
  }

  const mayListen = c => !!((c.stt && canRecord()) || (SR && secure()));

  // Records one question with the microphone and sends it to NJ's speech
  // server. Stops by itself after a short silence once speech has started.
  function recordOnce(lg, on) {
    let stop = () => {}, cancelled = false;
    const p = (async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const AC = root.AudioContext || root.webkitAudioContext;
      const ac = AC ? new AC() : null;
      let an = null;
      if (ac) { an = ac.createAnalyser(); an.fftSize = 1024; ac.createMediaStreamSource(stream).connect(an); }
      const mime = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/webm", "audio/mp4"].find(m => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || "";
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      const done = new Promise(res => { rec.onstop = res; });
      const t0 = Date.now(); let spoke = 0, lastLoud = 0, timer = 0, noise = 0.01;
      const buf = an ? new Float32Array(an.fftSize) : null;
      const finish = () => { clearInterval(timer); if (rec.state !== "inactive") rec.stop(); };
      stop = finish;
      rec.start(250);
      timer = setInterval(() => {
        const now = Date.now();
        if (an) {
          an.getFloatTimeDomainData(buf);
          let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
          const rms = Math.sqrt(s / buf.length);
          if (!spoke && now - t0 < 600) noise = Math.max(noise, rms * 1.6); // room noise in the first moment
          on.level && on.level(Math.min(1, rms * 8));
          if (rms > Math.max(0.02, noise)) { lastLoud = now; if (!spoke) spoke = now; }
          if (spoke && now - lastLoud > 1300) finish();          // finished speaking
          if (!spoke && now - t0 > QUIET_MS) { cancelled = true; finish(); } // never spoke
        } else if (now - t0 > 7000) finish();
        if (now - t0 > MAX_SPEECH) finish();
      }, 100);
      await done;
      stream.getTracks().forEach(x => x.stop());
      if (ac) ac.close().catch(() => {});
      if (cancelled || !chunks.length) return "";
      on.processing && on.processing();
      const blob = new Blob(chunks, { type: rec.mimeType || mime || "audio/webm" });
      const r = await fetch("api/voice/stt?lang=" + lg, { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
      if (!r.ok) { const e = new Error("speech server " + r.status); e.server = true; throw e; }
      // The speech server detects the spoken language itself (any language).
      const j = await r.json();
      return { text: (j.text || "").trim(), lang: j.lang || "" };
    })();
    return { promise: p, stop: () => stop(), cancel: () => { cancelled = true; stop(); } };
  }

  // Browser recognition (on-device when it can). Interim words are shown live.
  function recogniseOnce(lg, local, on) {
    const r = new SR();
    r.lang = LOCALE[lg]; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    if (local && "processLocally" in r) r.processLocally = true;
    let text = "", cancelled = false, quiet = setTimeout(() => { cancelled = true; try { r.abort(); } catch (_) {} }, QUIET_MS);
    const p = new Promise((res, rej) => {
      r.onresult = e => {
        clearTimeout(quiet);
        text = [...e.results].map(x => x[0].transcript).join(" ");
        on.interim && on.interim(text);
      };
      r.onerror = e => { clearTimeout(quiet); if (["no-speech", "aborted"].includes(e.error)) return; const er = new Error(e.error); er.code = e.error; rej(er); };
      r.onend = () => { clearTimeout(quiet); res(cancelled ? "" : text.trim()); };
    });
    try { r.start(); } catch (e) { return { promise: Promise.reject(e), stop() {}, cancel() {} }; }
    return { promise: p, stop: () => { try { r.stop(); } catch (_) {} }, cancel: () => { cancelled = true; try { r.abort(); } catch (_) {} } };
  }

  // ------------------------------------------------------------ speaking
  // The answer as it should sound: no markdown, links, source lists or table
  // rules; table rows read as short phrases; long answers cut at a sentence.
  function spokenText(md, lg = lang()) {
    let s = String(md || "");
    s = s.replace(/```[\s\S]*?```/g, " ");
    s = s.replace(/^\s*(sources?|स्रोत|સ્ત્રોત)\b[^\n]*$/gim, " ");
    s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/https?:\/\/\S+/g, " ");
    s = s.split("\n").map(line => {
      if (/^\s*\|?\s*:?-{2,}/.test(line)) return "";               // table rule
      if (/^\s*\|.*\|\s*$/.test(line)) return line.split("|").map(c => c.trim()).filter(Boolean).join(", ") + ".";
      return line.replace(/^\s*#{1,6}\s*/, "").replace(/^\s*[-*+•]\s+/, "").replace(/^\s*(\d+)[.)]\s+/, "$1. ").replace(/^\s*>\s?/, "");
    }).join("\n");
    s = s.replace(/[*_`~#]+/g, "").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "");
    s = s.replace(/([^.!?।\n:])\n+/g, "$1. ").replace(/\s+/g, " ").replace(/\s+([.,!?।])/g, "$1").replace(/([.!?।])\1+/g, "$1").trim();
    if (s.length > SPOKEN_MAX) {
      const cut = s.slice(0, SPOKEN_MAX), end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("। "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
      s = (end > SPOKEN_MAX / 3 ? cut.slice(0, end + 1) : cut + "…") + " " + (REST[lg] || REST.en);
    }
    return s;
  }
  const REST = { en: "The full answer is on your screen.", hi: "पूरा जवाब आपकी स्क्रीन पर है।", gu: "પૂરો જવાબ તમારી સ્ક્રીન પર છે." };

  // Only voices that run on this device: a cloud voice would send the answer
  // (which can hold portfolio figures) to the browser maker's servers.
  function voices() { try { return (root.speechSynthesis && speechSynthesis.getVoices()) || []; } catch (_) { return []; } }
  function localVoice(lg) {
    const loc = (LOCALE[lg] || lg).toLowerCase(), base = lg;
    const vs = voices().filter(v => v.localService);
    return vs.find(v => v.lang.replace("_", "-").toLowerCase() === loc)
      || vs.find(v => v.lang.toLowerCase().startsWith(base + "-") || v.lang.toLowerCase() === base)
      || null;
  }
  if (root.speechSynthesis && speechSynthesis.addEventListener) speechSynthesis.addEventListener("voiceschanged", () => {});

  async function speakEngine(lg) {
    const c = await config();
    if (c.tts) return "server";
    if (root.speechSynthesis) {
      if (!voices().length) await new Promise(r => { const tm = setTimeout(r, 800); speechSynthesis.addEventListener("voiceschanged", () => { clearTimeout(tm); r(); }, { once: true }); });
      if (localVoice(lg)) return "local";
    }
    return null;
  }

  // Reads text aloud. Returns { promise, stop }; the promise resolves when the
  // reading ends (or is stopped) and to false if nothing could read it.
  function speak(text, lg, engine) {
    let stopped = false, audio = null;
    if (engine === "server") {
      const ctrl = new AbortController();
      const p = (async () => {
        const r = await fetch("api/voice/tts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang: lg }), signal: ctrl.signal });
        if (!r.ok) throw new Error("speech server " + r.status);
        const url = URL.createObjectURL(await r.blob());
        if (stopped) return true;
        audio = new Audio(url);
        await new Promise(res => { audio.onended = audio.onerror = audio.onpause = res; audio.play().catch(res); });
        URL.revokeObjectURL(url);
        return true;
      })().catch(e => (stopped || e.name === "AbortError" ? true : Promise.reject(e)));
      return { promise: p, stop: () => { stopped = true; ctrl.abort(); if (audio) audio.pause(); } };
    }
    if (engine === "local") {
      const v = localVoice(lg);
      // Chrome cuts long utterances short: read sentence by sentence.
      const parts = text.match(/[^.!?।]+[.!?।]?/g) || [text];
      const p = new Promise(res => {
        let i = 0;
        const next = () => {
          if (stopped || i >= parts.length) return res(true);
          const u = new SpeechSynthesisUtterance(parts[i++].trim());
          u.voice = v; u.lang = v.lang; u.rate = 1.02;
          u.onend = next; u.onerror = next;
          speechSynthesis.speak(u);
        };
        speechSynthesis.cancel(); next();
      });
      return { promise: p, stop: () => { stopped = true; speechSynthesis.cancel(); } };
    }
    return { promise: Promise.resolve(false), stop() {} };
  }

  // ------------------------------------------------------------ per chat
  const MIC = '<svg class="ic-mic" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/></svg>'
    + '<svg class="ic-wave" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/></svg>';
  const bots = {};

  // opts: { id, form, input, before (button the mic goes in front of),
  //         ask(text), stop() (stop the reply in progress), mascot() }
  function attach(o) {
    const form = o.form, input = o.input;
    if (!form || !input || form.querySelector(".chat-mic")) return null;
    const btn = document.createElement("button");
    btn.type = "button"; btn.className = "chat-icon chat-mic"; btn.innerHTML = MIC; btn.hidden = true;
    form.insertBefore(btn, o.before || form.querySelector("button[type=submit]"));
    const bar = document.createElement("div");
    bar.className = "voice-bar"; bar.hidden = true; bar.setAttribute("role", "status"); bar.setAttribute("aria-live", "polite");
    bar.innerHTML = '<span class="vb-dot" aria-hidden="true"></span><span class="vb-text"></span><span class="vb-heard"></span><button type="button" class="vb-end"></button>';
    form.parentNode.insertBefore(bar, form);
    const st = { o, btn, bar, state: "idle", on: false, armed: false, job: null, lg: "en", sayEngine: null, notedVoice: {} };
    bots[o.id] = st;

    const set = (state, msg, heard) => {
      st.state = state;
      btn.dataset.state = state;
      form.classList.toggle("voice-on", st.on);
      const label = st.on ? t("Stop voice chat") : t("Talk to WealthGenix");
      btn.setAttribute("aria-label", label); btn.title = label; btn.setAttribute("aria-pressed", String(st.on));
      bar.hidden = !st.on && !msg;
      bar.dataset.state = state;
      bar.querySelector(".vb-text").textContent = msg || "";
      bar.querySelector(".vb-heard").textContent = heard ? "“" + heard + "”" : "";
      bar.querySelector(".vb-end").textContent = t(st.on ? "End" : "OK");
      bar.querySelector(".vb-end").hidden = !st.on && !msg;
      const m = o.mascot && o.mascot();
      if (m && m.setState && state === "speaking") m.setState("talking");
      if (m && m.setState && state === "listening") { m.setState("idle"); if (m.listen) m.listen(); }
    };
    st.set = set;
    const end = (msg) => {
      st.on = false; st.armed = false; askLang = null;
      if (st.job) { st.job.cancel ? st.job.cancel() : st.job.stop(); st.job = null; }
      set("idle", msg || "");
      if (msg) { clearTimeout(st.hideT); st.hideT = setTimeout(() => { if (!st.on) set("idle", ""); }, 6000); }
    };
    st.end = end;

    async function listen() {
      if (!st.on) return;
      st.lg = lang();
      const eng = await listenEngine(st.lg);
      if (!st.on) return;
      if (!eng) return end(t("Voice input is not available in this browser. Please type your question."));
      const name = { en: "English", hi: "हिन्दी", gu: "ગુજરાતી" }[st.lg];
      const auto = eng === "server" && (await config()).autoLang;
      set("listening", (auto ? t("Listening… speak in any language") : t("Listening… speak in") + " " + name)
        + (eng === "cloud" ? " · " + t("your browser's speech service hears the question") : ""));
      const hooks = {
        interim: txt => { set("listening", bar.querySelector(".vb-text").textContent, txt); const m = o.mascot && o.mascot(); if (m && m.listen) m.listen(); },
        processing: () => set("thinking", t("Getting your words…")),
        level: v => { bar.style.setProperty("--lvl", v.toFixed(2)); const m = o.mascot && o.mascot(); if (m && m.listen && v > 0.15) m.listen(); },
      };
      st.job = eng === "server" ? recordOnce(st.lg, hooks) : recogniseOnce(st.lg, eng === "local", hooks);
      let text = "", spoken = "";
      try { const res = await st.job.promise; text = typeof res === "string" ? res : res.text; spoken = typeof res === "string" ? "" : res.lang; }
      catch (e) {
        st.job = null;
        if (!st.on) return;
        const why = e && (e.name === "NotAllowedError" || e.code === "not-allowed" || e.code === "service-not-allowed")
          ? "Microphone permission is off. Allow the microphone for this site to talk to WealthGenix."
          : e && e.server ? "The speech server is not responding right now. Please type your question."
          : e && e.code === "network" ? "Voice input needs the browser's speech service, which can't be reached. Please type your question."
          : "Could not hear you. Please try again or type your question.";
        return end(t(why));
      }
      st.job = null;
      if (!st.on) return;
      if (!text) return end(t("I didn't hear anything, so voice chat is paused. Tap the mic to talk again."));
      st.armed = true;
      // Spoken in another language than the site's: answer and read it out in that language.
      st.lg = spoken || st.lg;
      askLang = spoken || null;
      set("thinking", t("Thinking about your question…"), text);
      o.ask(text);
    }

    async function toggle() {
      if (st.on) return end();
      if (o.stop) o.stop();
      st.on = true; clearTimeout(st.hideT);
      listen();
    }
    st.listen = listen;
    btn.addEventListener("click", toggle);
    bar.querySelector(".vb-end").addEventListener("click", () => end());
    // Typing a question takes over from voice.
    input.addEventListener("input", () => { if (st.on && input.value.trim()) end(); });
    form.addEventListener("submit", () => { if (st.armed || st.on) end(); }, true);

    // Show the mic where something may listen. On-device support is only
    // asked for when the mic is tapped (some browser builds handle that badly
    // and it can start a language download).
    config().then(c => { btn.hidden = !mayListen(c); });
    addEventListener("xray:lang", () => { end(); set("idle", ""); });
    set("idle", "");
    return st;
  }

  // The chat calls this when the answer to the latest question is on screen
  // (or failed). A question asked by voice gets its answer read out, then the
  // bot listens again.
  async function answered(id, text, failed) {
    const st = bots[id];
    askLang = null;
    if (!st || !st.armed || !st.on) return;
    st.armed = false;
    const lg = st.lg;
    const eng = await speakEngine(lg);
    if (!st.on) return;
    if (!eng) {
      // No voice on this device for this language: the answer stays on
      // screen and the conversation goes on.
      if (!st.notedVoice[lg]) { st.notedVoice[lg] = true; set2(st, "idle", t("No voice on this device for this language. The answer is on screen.")); await wait(2200); }
      if (st.on && !failed) return st.listen();
      return st.end();
    }
    set2(st, "speaking", t("Reading the answer… tap the mic to stop"));
    st.job = speak(spokenText(text, lg), lg, eng);
    try { await st.job.promise; } catch (_) { st.job = null; return st.end(t("The speech server is not responding right now. The answer is on screen.")); }
    st.job = null;
    if (!st.on) return;
    if (failed) return st.end();
    st.listen();
  }
  const set2 = (st, s, m) => st.set(s, m);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  // Stop button / Clear chat / panel closed: voice stops too.
  function stop(id) { const st = bots[id]; if (st && (st.on || st.job)) st.end(); }
  function active(id) { const st = bots[id]; return !!(st && st.on); }

  // The language of the question being asked by voice (detected from the audio),
  // for the chats to answer in; null for a typed question.
  let askLang = null;
  root.XRayVoice = { attach, answered, stop, active, spokenText, config, askLang: () => askLang, _engines: { listenEngine, speakEngine, localVoice } };
})(window);
