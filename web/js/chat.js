/* ==========================================================================
   NJ WealthGenix — Ask WealthGenix chat
   ChatService  conversation state for the session + streaming replies
                (calls our own server, which holds the model key)
   ChatUI       the one chat panel (#chat). It sits in the report, and the
                robot mascot opens it as a bottom sheet (85% height) that
                scales out of the robot. Works before any scan has run.
   ========================================================================== */
(function (root) {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const L = () => root.I18N, t = s => (L() ? L().t(s) : s), f = (k, v) => (L() ? L().f(k, v) : k);

  // ---------------------------------------------------------- service
  class ChatService {
    constructor(ai) { this.ai = ai; this.history = []; this.analysis = null; this.pending = null; }
    setAnalysis(a) { this.analysis = a || null; }
    get busy() { return !!this.pending; }
    clear() { this.abort(); this.history = []; }
    // Drop the reply in progress without keeping any of it (Clear chat).
    abort() { if (this.pending) this.pending.ctrl.abort(); this.pending = null; }
    // Stop button: cancel the reply in progress. What had arrived so far is
    // kept as the answer, so a follow-up question still has its context; if
    // nothing had arrived, the unanswered question is dropped from the context.
    stop() {
      const p = this.pending;
      if (!p) return "";
      this.abort();
      const partial = p.text.trim();
      if (partial) this.history.push({ role: "assistant", content: partial });
      else if (this.history.length && this.history[this.history.length - 1].role === "user") this.history.pop();
      return partial;
    }
    // Adds the question to the history and streams the answer. A reply still
    // in progress is stopped first, so a new question always goes through. On
    // failure the question stays in the history so retry() can ask again.
    async send(text, onToken) {
      this.stop();
      // A question that failed and was not retried is dropped from the context.
      if (this.history.length && this.history[this.history.length - 1].role === "user") this.history.pop();
      this.history.push({ role: "user", content: text });
      return this.retry(onToken);
    }
    async retry(onToken) {
      this.abort();
      const p = this.pending = { ctrl: new AbortController(), text: "" };
      const tok = piece => { if (this.pending === p) { p.text += piece; onToken(piece); } };
      this.note = null; // "fallback" (built-in answer) or "cut" (the model stopped mid-answer)
      try {
        const reply = await this.ai.chatStream(this.analysis, this.history.slice(-12), L() ? L().lang : "en", tok,
          { signal: p.ctrl.signal, onNote: n => { if (this.pending === p) this.note = n; } });
        if (this.pending !== p) return null; // stopped, cleared or replaced meanwhile
        this.history.push({ role: "assistant", content: reply });
        return reply;
      } catch (e) {
        if (this.pending !== p) return null;
        throw e;
      } finally {
        if (this.pending === p) this.pending = null;
      }
    }
  }

  // ---------------------------------------------------------- UI
  const R = () => root.Mascot;
  let svc, chat, home, sheet, panel, log, chips, input, sendBtn, sendLabel, banner, origin = null, opts = {};
  let busy = false, seq = 0, live = null; // live: the reply on screen right now ({ wait, m })

  // Web sources at the end of an answer ("Sources (web, ...): site https://...")
  // become links. Built from text nodes, so the model's text is never parsed as HTML.
  function linkify(node) {
    const text = node.textContent;
    if (!/https?:\/\//.test(text)) return;
    node.textContent = "";
    text.split(/(https?:\/\/[^\s;)]+)/).forEach((part, i) => {
      if (i % 2) { const a = document.createElement("a"); a.href = part; a.target = "_blank"; a.rel = "noopener noreferrer"; a.className = "src-link"; a.title = part; a.textContent = part.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]; node.appendChild(a); }
      else if (part) node.appendChild(document.createTextNode(part));
    });
  }
  if (typeof window !== "undefined") window.XRayLinkify = linkify;
  // A bot answer as structured blocks (lists, tables, headings, links): see md.js.
  const MD = () => root.XRayMarkdown;
  function show(node, text) { if (MD()) MD().render(node, text); else { node.textContent = text; linkify(node); } }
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
    { label: t("Scan your portfolio"), action: "scan", cls: "chip-cta" },
  ];

  function greet() {
    if (svc.analysis) addMsg("bot", f("chat.hi", { n: svc.analysis.investor.name.split(" ")[0] }));
    else addMsg("bot", f("gen.hi"));
  }

  // While a reply is coming, the send button turns into Stop. Typing a new
  // question turns it back into Send: sending then stops the current reply
  // and asks the new question (Enter does the same).
  function syncButton() {
    const stopMode = busy && !input.value.trim();
    sendBtn.classList.toggle("is-stop", stopMode);
    sendBtn.type = stopMode ? "button" : "submit";
    sendLabel.textContent = t(stopMode ? "Stop" : "Send");
    sendBtn.setAttribute("aria-label", t(stopMode ? "Stop generating" : "Send"));
    sendBtn.title = t(stopMode ? "Stop generating" : "Send");
    chat.classList.toggle("is-busy", busy);
    log.setAttribute("aria-busy", busy ? "true" : "false");
  }
  function setBusy(on) { busy = on; syncButton(); }

  // Ends the reply on screen: keeps what had arrived and marks it as stopped.
  function stopReply() {
    if (!busy) return;
    seq++; // the ask() in progress must not touch the UI any more
    const cur = live; live = null;
    svc.stop();
    if (cur) {
      cur.wait.remove();
      if (cur.m && cur.raw.trim()) {
        show(cur.m, cur.raw.trim());
        cur.m.removeAttribute("aria-busy");
        cur.m.appendChild(el("span", "stopped-tag", t("Stopped")));
      } else {
        if (cur.m) cur.m.remove();
        addNote(t("Stopped"));
      }
    }
    R().setState("idle");
    setBusy(false);
  }

  async function ask(q, isRetry) {
    q = (q || "").trim();
    if (!q) return;
    if (busy) stopReply(); // a new question while a reply is coming: stop it, then ask
    const my = ++seq;
    setBusy(true);
    log.querySelectorAll(".msg.err").forEach(x => x.remove()); // only the latest question can be retried
    if (!isRetry) addMsg("me", q);
    const wait = typing();
    const cur = live = { wait, m: null, raw: "" };
    R().setState("thinking");
    const mine = () => my === seq;
    const onToken = piece => {
      if (!mine()) return;
      if (!cur.m) { wait.remove(); cur.m = addMsg("bot", ""); cur.m.setAttribute("aria-busy", "true"); R().setState("talking"); }
      cur.raw += piece; show(cur.m, cur.raw); scrollEnd();
    };
    try {
      const reply = await (isRetry ? svc.retry(onToken) : svc.send(q, onToken));
      if (reply == null || !mine()) return; // stopped, cleared or replaced meanwhile
      if (!cur.m) onToken(reply);
      show(cur.m, cur.raw.trim());
      cur.m.removeAttribute("aria-busy");
      if (svc.note) {
        const tag = el("span", "stopped-tag", t(svc.note === "cut" ? "Answer cut off" : "Quick answer · AI model unavailable"));
        tag.title = t(svc.note === "cut" ? "The AI model stopped before finishing. Ask again for a full answer."
          : "The AI model did not answer, so this is WealthGenix's built-in answer.");
        cur.m.appendChild(tag);
      }
      R().setState("happy");
      // A reply that suggests an NJ advisor gets direct actions: call the
      // advisor now (their number) or book a free call.
      const adv = root.NJAdvisor && root.NJAdvisor.contact();
      if (adv && /\b(advis[oe]r|partner)s?\b|सलाहकार|पार्टनर|સલાહકાર|પાર્ટનર/i.test(cur.m.textContent)) {
        const row = el("div", "msg-actions");
        if (adv.phone) {
          const call = el("a", "chip-cta msg-cta", `📞 ${t("Call now")} · ${root.NJAdvisor.phoneLabel(adv.phone)}`);
          call.href = "tel:" + adv.phone.replace(/\s/g, ""); call.title = adv.name; row.appendChild(call);
        }
        if (svc.analysis) { const b = el("button", "chip-cta msg-cta", t("Book a free call")); b.type = "button"; b.setAttribute("data-lead", ""); row.appendChild(b); }
        if (row.childNodes.length) { log.appendChild(row); scrollEnd(); }
      }
      // Before a scan, a portfolio question gets a button to start one.
      if (!svc.analysis && root.XRayAI.generalTopic(q) === "review") {
        const b = el("button", "chip-cta msg-cta", t("Scan your portfolio")); b.type = "button"; b.dataset.action = "scan";
        log.appendChild(b); scrollEnd();
      }
    } catch (e) {
      if (!mine() || (e && e.name === "AbortError")) return;
      console.warn("[WealthGenix] chat failed", e);
      wait.remove();
      if (cur.m) cur.m.remove();
      R().setState("error");
      const err = el("div", "msg bot err");
      const why = e && e.offline ? "You're offline. Answers will work again when you're back online."
        : e && e.timeout ? "WealthGenix is taking too long to answer. Try again in a moment."
        : "Couldn't reach the AI. Check your connection and try again.";
      err.appendChild(el("span", "", t(why)));
      const rb = el("button", "retry", t("Retry")); rb.type = "button";
      rb.onclick = () => { err.remove(); ask(q, true); };
      err.appendChild(rb); log.appendChild(err); scrollEnd();
    } finally {
      if (mine()) { live = null; wait.remove(); setBusy(false); }
    }
  }

  function clearChat() {
    seq++; live = null;
    svc.clear(); setBusy(false);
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
    setTimeout(() => {
      if (root.WGAccount && document.body.classList.contains("scan-locked")) return root.WGAccount.goScan(); // login first
      const s = $("#scan"); if (s) s.scrollIntoView({ behavior: reduced() ? "auto" : "smooth" });
    }, 300);
  }

  function updateOnline() {
    const off = navigator.onLine === false && root.XRayAI.status.live;
    banner.hidden = !off;
  }

  function init(o = {}) {
    opts = o;
    svc = new ChatService(o.ai || root.XRayAI);
    chat = $("#chat"); log = $("#chatLog"); chips = $("#chatChips"); input = $("#chatInput");
    sendBtn = $("#chatSend") || $("#chatForm button");
    sendLabel = $(".lbl", sendBtn) || sendBtn;
    banner = $("#chatOffline");
    sheet = $("#chatSheet"); panel = $("#sheetPanel");
    home = document.createComment("chat home");
    chat.parentNode.insertBefore(home, chat);
    // Robot avatar in the chat header.
    const bot = $(".chat-head .bot", chat); bot.innerHTML = ""; bot.appendChild(R().create("robot-avatar"));

    $("#chatForm").addEventListener("submit", e => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) { if (busy) stopReply(); return; }
      input.value = ""; ask(v);
    });
    // In Stop mode the button is type=button, so the click does not submit.
    sendBtn.addEventListener("click", () => { if (sendBtn.classList.contains("is-stop")) { stopReply(); input.focus({ preventScroll: true }); } });
    chat.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.action === "scan") return goScan();
      if (b.parentElement === chips) ask(b.textContent);
    });
    input.addEventListener("input", () => { R().listen(); syncButton(); });
    bot.addEventListener("click", () => { if (!busy) R().poke(); });
    $("#chatClear").addEventListener("click", clearChat);
    $("#chatClose").addEventListener("click", close);
    sheet.addEventListener("click", e => { if (e.target.hasAttribute("data-sheet-close")) close(); });
    addEventListener("online", updateOnline); addEventListener("offline", updateOnline);
    // Language switch: refresh the general chips (report chips are redrawn by the app).
    addEventListener("xray:lang", () => { if (!svc.analysis) setChips(generalChips()); syncButton(); });

    $("#chatModel").textContent = t("AI analyst · demo mode");
    greet(); setChips(generalChips()); syncButton();
  }
  function refreshStatus() {
    const s = root.XRayAI.status;
    if (!svc.analysis) $("#chatModel").textContent = s.live ? f("powered.by", { m: s.model }) : t("AI analyst · demo mode");
    updateOnline();
  }

  root.ChatService = ChatService;
  root.ChatUI = { init, open, close, setReport, ask, stop: stopReply, clear: clearChat, refreshStatus, get busy() { return busy; }, get service() { return svc; } };
})(window);
