/* ==========================================================================
   NJ WealthGenix — Ask WealthGenix chat
   ChatService  conversation state for the session + streaming replies
                (calls our own server, which holds the model key)
   ChatUI       the one chat panel (#chat). It sits in the report, and the
                robot mascot opens it as a bottom sheet (85% height) that
                scales out of the robot. Works before any X-Ray has run.
   ========================================================================== */
(function (root) {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const L = () => root.I18N, t = s => (L() ? L().t(s) : s), f = (k, v) => (L() ? L().f(k, v) : k);

  // ---------------------------------------------------------- service
  class ChatService {
    constructor(ai) { this.ai = ai; this.history = []; this.analysis = null; this.ctrl = null; }
    setAnalysis(a) { this.analysis = a || null; }
    clear() { this.abort(); this.history = []; }
    abort() { if (this.ctrl) this.ctrl.abort(); this.ctrl = null; }
    // Adds the question to the history and streams the answer. On failure the
    // question stays in the history so retry() can ask again.
    async send(text, onToken) {
      // A question that failed and was not retried is dropped from the context.
      if (this.history.length && this.history[this.history.length - 1].role === "user") this.history.pop();
      this.history.push({ role: "user", content: text });
      return this.retry(onToken);
    }
    async retry(onToken) {
      this.abort();
      const ctrl = this.ctrl = new AbortController();
      const reply = await this.ai.chatStream(this.analysis, this.history.slice(-12), L() ? L().lang : "en", onToken, { signal: ctrl.signal });
      if (ctrl.signal.aborted) return null;
      this.history.push({ role: "assistant", content: reply });
      this.ctrl = null;
      return reply;
    }
  }

  // ---------------------------------------------------------- UI
  const R = () => root.Mascot;
  let svc, chat, home, sheet, panel, log, chips, input, sendBtn, banner, busy = false, origin = null, opts = {};

  function el(tag, cls, text) { const d = document.createElement(tag); if (cls) d.className = cls; if (text != null) d.textContent = text; return d; }
  function scrollEnd() { log.scrollTop = log.scrollHeight; }
  function addMsg(who, text) { const d = el("div", "msg " + who, text); log.appendChild(d); scrollEnd(); return d; }
  function addNote(text) { const d = el("div", "chat-note", text); log.appendChild(d); scrollEnd(); return d; }

  function typing() {
    const d = el("div", "msg bot wait");
    d.setAttribute("aria-label", t("WealthGenix is thinking…"));
    d.appendChild(R().create("robot-mini"));
    const dots = el("span", "dots"); dots.innerHTML = "<i></i><i></i><i></i>"; d.appendChild(dots);
    log.appendChild(d); scrollEnd(); return d;
  }

  function setChips(list) {
    chips.innerHTML = "";
    list.forEach(item => {
      const b = el("button", item.cls || "", item.label); b.type = "button";
      if (item.action) b.dataset.action = item.action;
      chips.appendChild(b);
    });
  }
  const generalChips = () => [
    { label: t("How can I start investing?") }, { label: t("Explain mutual funds") }, { label: t("Review my portfolio") },
    { label: t("Run free X-Ray"), action: "scan", cls: "chip-cta" },
  ];

  function greet() {
    if (svc.analysis) addMsg("bot", f("chat.hi", { n: svc.analysis.investor.name.split(" ")[0] }));
    else addMsg("bot", f("gen.hi"));
  }

  async function ask(q, isRetry) {
    q = (q || "").trim();
    if (!q || busy) return;
    busy = true; sendBtn.disabled = true;
    log.querySelectorAll(".msg.err").forEach(x => x.remove()); // only the latest question can be retried
    if (!isRetry) addMsg("me", q);
    const wait = typing();
    R().setState("thinking");
    let m = null;
    const onToken = piece => {
      if (!m) { wait.remove(); m = addMsg("bot", ""); m.setAttribute("aria-busy", "true"); R().setState("talking"); }
      m.textContent += piece; scrollEnd();
    };
    try {
      const reply = await (isRetry ? svc.retry(onToken) : svc.send(q, onToken));
      if (reply == null) return; // cleared meanwhile
      if (!m) onToken(reply);
      m.textContent = m.textContent.trim();
      m.removeAttribute("aria-busy");
      R().setState("happy");
      // Before an X-Ray, a portfolio question gets a button to start one.
      if (!svc.analysis && root.XRayAI.generalTopic(q) === "review") {
        const b = el("button", "chip-cta msg-cta", t("Run free X-Ray")); b.type = "button"; b.dataset.action = "scan";
        log.appendChild(b); scrollEnd();
      }
    } catch (e) {
      if (e && e.name === "AbortError") return;
      console.warn("[WealthGenix] chat failed", e);
      wait.remove(); if (m) m.remove();
      R().setState("error");
      const err = el("div", "msg bot err");
      err.appendChild(el("span", "", t(e && e.offline ? "You're offline. Answers will work again when you're back online." : "Couldn't reach the AI. Check your connection and try again.")));
      const rb = el("button", "retry", t("Retry")); rb.type = "button";
      rb.onclick = () => { err.remove(); ask(q, true); };
      err.appendChild(rb); log.appendChild(err); scrollEnd();
    } finally {
      busy = false; sendBtn.disabled = false;
      wait.remove();
    }
  }

  function clearChat() {
    svc.clear(); busy = false; sendBtn.disabled = false;
    log.innerHTML = ""; R().setState("idle");
    greet();
  }

  // Called by the app when a report is shown (also on re-render after a
  // language switch: same analysis, so only the chips and header update).
  function setReport(analysis, { chipList, model } = {}) {
    $("#chatModel").textContent = model;
    if (analysis !== svc.analysis) {
      const had = svc.history.length > 0;
      svc.setAnalysis(analysis);
      if (had) addNote(f("chat.loaded", { n: analysis.investor.name }));
      else log.innerHTML = "";
      greet();
    }
    setChips(chipList.map(label => ({ label })));
  }

  // ---------------------------------------------------------- sheet
  function trapFocus(e) {
    if (e.key === "Escape") { e.preventDefault(); return close(); }
    if (e.key !== "Tab") return;
    const items = [...panel.querySelectorAll("button, input, [tabindex]:not([tabindex='-1'])")].filter(x => !x.disabled && x.offsetParent);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function open(fromEl) {
    if (!sheet.hidden) return;
    origin = fromEl || null;
    $("#sheetSlot").appendChild(chat); // the same chat, moved into the sheet
    chat.classList.add("in-sheet");
    const m = origin && origin.closest(".mascot");
    sheet.dataset.side = m ? m.dataset.side : "right";
    sheet.hidden = false;
    R().setHidden("sheet", true);
    document.documentElement.classList.add("sheet-open");
    // Scale out of the robot: transform-origin = robot centre inside the panel.
    const pr = panel.getBoundingClientRect();
    if (origin) {
      const r = origin.getBoundingClientRect();
      panel.style.transformOrigin = `${r.left + r.width / 2 - pr.left}px ${r.top + r.height / 2 - pr.top}px`;
    }
    requestAnimationFrame(() => sheet.classList.add("open"));
    document.addEventListener("keydown", trapFocus);
    setTimeout(() => { scrollEnd(); input.focus({ preventScroll: true }); }, reduced() ? 0 : 260);
  }
  function close() {
    if (sheet.hidden) return;
    sheet.classList.remove("open");
    document.removeEventListener("keydown", trapFocus);
    const done = () => {
      sheet.hidden = true;
      chat.classList.remove("in-sheet");
      home.parentNode.insertBefore(chat, home); // back into the report
      document.documentElement.classList.remove("sheet-open");
      R().setHidden("sheet", false);
      if (origin && origin.isConnected) origin.focus({ preventScroll: true });
    };
    reduced() ? done() : setTimeout(done, 280);
  }

  function goScan() {
    close();
    setTimeout(() => { const s = $("#scan"); if (s) s.scrollIntoView({ behavior: reduced() ? "auto" : "smooth" }); }, 300);
  }

  function updateOnline() {
    const off = navigator.onLine === false && root.XRayAI.status.live;
    banner.hidden = !off;
  }

  function init(o = {}) {
    opts = o;
    svc = new ChatService(root.XRayAI);
    chat = $("#chat"); log = $("#chatLog"); chips = $("#chatChips"); input = $("#chatInput");
    sendBtn = $("#chatForm button[type=submit]") || $("#chatForm button");
    banner = $("#chatOffline");
    sheet = $("#chatSheet"); panel = $("#sheetPanel");
    home = document.createComment("chat home");
    chat.parentNode.insertBefore(home, chat);
    // Robot avatar in the chat header.
    const bot = $(".chat-head .bot", chat); bot.innerHTML = ""; bot.appendChild(R().create("robot-avatar"));

    $("#chatForm").addEventListener("submit", e => { e.preventDefault(); const v = input.value; input.value = ""; ask(v); });
    chat.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.action === "scan") return goScan();
      if (b.parentElement === chips) ask(b.textContent);
    });
    input.addEventListener("input", () => R().listen());
    bot.addEventListener("click", () => { if (!busy) R().poke(); });
    $("#chatClear").addEventListener("click", clearChat);
    $("#chatClose").addEventListener("click", close);
    sheet.addEventListener("click", e => { if (e.target.hasAttribute("data-sheet-close")) close(); });
    addEventListener("online", updateOnline); addEventListener("offline", updateOnline);
    // Language switch: refresh the general chips (report chips are redrawn by the app).
    addEventListener("xray:lang", () => { if (!svc.analysis) setChips(generalChips()); });

    $("#chatModel").textContent = t("AI analyst · demo mode");
    greet(); setChips(generalChips());
  }
  function refreshStatus() {
    const s = root.XRayAI.status;
    if (!svc.analysis) $("#chatModel").textContent = s.live ? f("powered.by", { m: s.model }) : t("AI analyst · demo mode");
    updateOnline();
  }

  root.ChatService = ChatService;
  root.ChatUI = { init, open, close, setReport, ask, clear: clearChat, refreshStatus, get service() { return svc; } };
})(window);
