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
    // A chart drawn in the chat (js/chatcharts.js): the question and a text
    // version of the chart go into the history, so follow-ups have context.
    record(question, reply) {
      this.stop();
      if (this.history.length && this.history[this.history.length - 1].role === "user") this.history.pop();
      this.history.push({ role: "user", content: question }, { role: "assistant", content: reply });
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
  let lastChart = null; // the last chart request, so "make it a pie" redraws it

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

  // ---------------------------------------------------------- thinking
  // While the model reads the prompt (the slow part on a small GPU), the chat
  // shows what WealthGenix is doing: staged steps that fit the question, the
  // robot thinking, and a shimmer where the answer will appear. The steps are
  // paced by time, not by the server, so they never claim work that does not happen
  // for this question (a general question never says "Reading your funds").
  const RX = {
    tax: /\btax|ltcg|stcg|80c|harvest|capital gain|टैक्स|आयकर|ટેક્સ|આવકવેરો/i,
    fixed: /\bfds?\b|fixed (deposit|income)|\bbonds?\b|\bncds?\b|debenture|\bppf\b|interest rate|एफडी|बॉन्ड|એફડી|બોન્ડ/i,
    stocks: /\bstocks?\b|\bshares?\b|\bipos?\b|sensex|शेयर|आईपीओ|શેર|આઈપીઓ/i,
    gold: /\bgold\b|\bsgbs?\b|सोना|गोल्ड|સોનું|ગોલ્ડ/i,
    goal: /\bgoal|retire|target|लक्ष्य|રિટાયર|લક્ષ્ય/i,
    cost: /\bcost|fee|expense|\bter\b|charges?|खर्च|लागत|ખર્ચ/i,
    overlap: /overlap|diversif|same stocks|ओवरलैप|डाइवर्स|ઓવરલેપ|ડાયવર્સ/i,
  };
  function thinkingSteps(q) {
    const AI = root.XRayAI || {};
    const ew = !!(root.NJRoles && root.NJRoles.role === "ewealth");
    const CC = root.XRayCharts, cr = CC && CC.detect(q, { last: lastChart });
    if (cr) {
      const live = ["top", "index"].includes(cr.metric);
      return ["Understanding your question…", live ? "Fetching live AMFI data…" : ew ? "Reading your holdings…" : svc.analysis ? "Reading your funds…" : "Looking up the facts…", "Drawing your chart…"];
    }
    const mine = AI.isPersonal ? AI.isPersonal(q, svc.analysis) : /\bmy\b/i.test(q);
    const steps = ["Understanding your question…"];
    if (ew && mine) steps.push("Opening your NJ account…", "Reading your holdings…");
    else if (svc.analysis && mine) steps.push("Reading your funds…");
    if (mine && (svc.analysis || ew)) {
      if (RX.tax.test(q)) steps.push("Checking tax rules…");
      else if (RX.fixed.test(q)) steps.push("Checking your FDs and bonds…");
      else if (RX.goal.test(q)) steps.push("Projecting your goal…");
      else if (RX.overlap.test(q)) steps.push("Checking overlap between funds…");
      else steps.push("Checking costs…", "Comparing with the benchmark…");
    } else if (AI.rankIntent && AI.rankIntent([{ role: "user", content: q }])) {
      steps.push("Fetching live AMFI data…", "Ranking schemes by return…");
    } else if (RX.stocks.test(q) || RX.gold.test(q)) {
      steps.push("Checking market data…");
    } else if (RX.tax.test(q)) {
      steps.push("Checking current tax rules…");
    } else if (RX.fixed.test(q)) {
      steps.push("Checking FD and bond rules…");
    } else {
      steps.push("Looking up the facts…");
    }
    steps.push("Writing your answer…");
    return steps;
  }
  const STEP_AT = [0, 700, 1900, 3600, 5600, 8000]; // ms when each step starts
  // Keeps a card in view at the end of a chat log. The card grows as steps
  // tick in (and while it animates in), so it is kept in view on every resize;
  // if the log is shorter than the card, the card's top stays visible.
  function keepInView(box, card) {
    if (!box || !card.isConnected) return;
    box.scrollTop = box.scrollHeight;
    const over = card.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
    if (over < 0) box.scrollTop += over;
  }
  // The thinking card. Used by Ask WealthGenix (General and E-Wealth) and by
  // the Partner Copilot (target = its own log, steps = its own wording).
  function thinkingCard(q, target, stepList) {
    const box = target || log;
    const d = el("div", "msg bot wait think");
    d.setAttribute("role", "status");
    d.setAttribute("aria-label", t("WealthGenix is thinking…"));
    const head = el("div", "think-head");
    const orb = el("span", "think-orb"); orb.appendChild(R().create("robot-mini")); head.appendChild(orb);
    head.appendChild(el("b", "think-title", t("WealthGenix is thinking…")));
    d.appendChild(head);
    const list = el("ol", "think-steps"); d.appendChild(list);
    const sk = el("div", "think-skel"); sk.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i++) sk.appendChild(el("i")); d.appendChild(sk);
    const hint = el("small", "think-hint", t("Taking a little longer than usual. Hang on…")); hint.hidden = true; d.appendChild(hint);
    const steps = stepList || thinkingSteps(q || ""), timers = [];
    const keep = () => keepInView(box, d);
    const tick = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle class="ring" cx="8" cy="8" r="6.5"/><path class="chk" d="M4.6 8.3l2.2 2.2 4.6-4.8"/></svg>';
    steps.forEach((s, i) => timers.push(setTimeout(() => {
      if (!d.isConnected) return;
      const prev = list.lastElementChild; if (prev) { prev.classList.remove("on"); prev.classList.add("done"); }
      const li = el("li", "on"); li.innerHTML = tick; li.appendChild(el("span", "lbl", t(s)));
      list.appendChild(li); d.dataset.step = i; keep();
    }, STEP_AT[Math.min(i, STEP_AT.length - 1)] + Math.max(0, i - STEP_AT.length + 1) * 2500)));
    timers.push(setTimeout(() => { if (d.isConnected) { hint.hidden = false; keep(); } }, 12000));
    // The card, the log and the panel can all change size while the card is
    // up (steps, the panel opening, a phone keyboard): stay at the card.
    const ro = root.ResizeObserver ? new ResizeObserver(() => { if (!d.classList.contains("leaving")) keep(); }) : null;
    if (ro) { ro.observe(d); ro.observe(box); }
    // Removing the card stops its timers and plays a short exit.
    d.remove = function () {
      timers.forEach(clearTimeout);
      if (ro) ro.disconnect();
      if (!this.isConnected) return;
      if (reduced()) return Element.prototype.remove.call(this);
      this.classList.add("leaving");
      setTimeout(() => Element.prototype.remove.call(this), 180);
    };
    box.appendChild(d); keep(); requestAnimationFrame(keep); return d;
  }
  const typing = q => thinkingCard(q);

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
      if (cur.raf) cancelAnimationFrame(cur.raf);
      if (cur.m) cur.m.classList.remove("streaming");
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

  // ---------------------------------------------------------- charts
  // "Bar graph of my profit each year", "pie of my asset mix"... are drawn
  // here from the scan / NJ records / AMFI data (js/chatcharts.js), never by
  // the model. Anything it can't draw gets a polite message and what it can.
  async function chartContext() {
    const role = root.NJRoles && root.NJRoles.role;
    const lang = L() ? L().lang : "en";
    const AI = root.XRayAI, D = root.XRayData;
    const ctx = {
      lang, mode: role === "ewealth" ? "ewealth" : "general", analysis: null, client: null,
      fetchJSON: url => AI.timedFetch(url, {}, 20000).then(r => (r.ok ? r.json() : null)),
      growth: D && D.growth ? h => D.growth(h || []) : null,
    };
    if (ctx.mode === "ewealth") {
      try { const me = await root.NJRoles.ensureSession(); ctx.client = me && me.client; } catch (_) { ctx.client = null; }
    } else ctx.analysis = svc.analysis;
    return ctx;
  }
  async function chartAsk(q, req, my, wait) {
    const CC = root.XRayCharts;
    const mine = () => my === seq;
    let res;
    try {
      const ctx = await chartContext();
      if (!mine()) return;
      [res] = await Promise.all([CC.answer(req, ctx), new Promise(r => setTimeout(r, reduced() ? 0 : 700))]); // let the steps show
      if (!mine()) return;
      lastChart = { ...req, metric: res.metric && res.metric !== "overview" ? res.metric : req.metric };
      wait.remove();
      const m = addMsg("bot", "");
      show(m, res.text);
      if (res.charts.length || res.notes.length) CC.render(m, res, ctx.lang);
      if (res.menu.length || res.action) {
        const row = el("div", "msg-actions cc-menu");
        if (res.action === "scan") { const b = el("button", "chip-cta msg-cta", t("Scan your portfolio")); b.type = "button"; b.dataset.action = "scan"; row.appendChild(b); }
        res.menu.forEach(x => { const b = el("button", "cc-ask", x); b.type = "button"; b.dataset.ask = x; row.appendChild(b); });
        log.appendChild(row);
      }
      scrollEnd();
      svc.record(q, CC.historyText(res));
      if (root.XRayAI.logLocal) root.XRayAI.logLocal(q, `chart drawn in the browser (${res.metric || req.metric}; ${["top", "index"].includes(res.metric) ? "AMFI data" : svc.analysis ? "the scan" : "no data needed"})`, CC.historyText(res), "the question asked for a chart");
      R().setState(res.failed ? "idle" : "happy");
    } catch (e) {
      if (!mine()) return;
      console.warn("[WealthGenix] chart failed", e);
      wait.remove();
      addMsg("bot", t("Sorry, I couldn't draw that chart just now. Please try again in a moment."));
      R().setState("error");
    } finally {
      if (mine()) { live = null; wait.remove(); setBusy(false); }
    }
    // "Chart my weak funds and tell me what to do about them": the chart covers the
    // first half; the rest is asked as a follow-up so it isn't dropped.
    const more = res && res.charts.length && CC.rest ? CC.rest(q) : null;
    if (more && mine()) ask(more, false, true);
  }

  async function ask(q, isRetry, silent) {
    q = (q || "").trim();
    if (!q) return;
    if (busy) stopReply(); // a new question while a reply is coming: stop it, then ask
    const my = ++seq;
    setBusy(true);
    log.querySelectorAll(".msg.err").forEach(x => x.remove()); // only the latest question can be retried
    if (!isRetry && !silent) addMsg("me", q); // silent: the second half of a chart request
    const creq = root.XRayCharts && root.XRayCharts.detect(q, { last: lastChart });
    if (creq) {
      const wait = typing(q);
      live = { wait, m: null, raw: "", shown: 0, raf: 0 };
      R().setState("thinking");
      return chartAsk(q, creq, my, wait);
    }
    const wait = typing(q);
    const cur = live = { wait, m: null, raw: "", shown: 0, raf: 0 };
    R().setState("thinking");
    const mine = () => my === seq;
    // Smooth reveal: tokens arrive in bursts, so the text on screen catches up
    // at a steady pace (faster when far behind) instead of jumping.
    const paint = () => {
      cur.raf = 0;
      if (!mine() || !cur.m) return;
      const behind = cur.raw.length - cur.shown;
      if (behind <= 0) return;
      cur.shown += reduced() ? behind : Math.max(2, Math.ceil(behind / 6));
      show(cur.m, cur.raw.slice(0, cur.shown)); scrollEnd();
      if (cur.shown < cur.raw.length) cur.raf = requestAnimationFrame(paint);
    };
    const onToken = piece => {
      if (!mine()) return;
      if (!cur.m) {
        cur.m = addMsg("bot streaming", "");
        if (wait.isConnected) log.insertBefore(cur.m, wait); // the answer takes the card's place as it folds away
        wait.remove(); cur.m.setAttribute("aria-busy", "true"); R().setState("talking");
      }
      cur.raw += piece;
      if (!cur.raf) cur.raf = requestAnimationFrame(paint);
    };
    const settle = () => { if (cur.raf) cancelAnimationFrame(cur.raf); cur.raf = 0; cur.shown = cur.raw.length; if (cur.m) cur.m.classList.remove("streaming"); };
    try {
      const reply = await (isRetry ? svc.retry(onToken) : svc.send(q, onToken));
      if (reply == null || !mine()) return; // stopped, cleared or replaced meanwhile
      if (!cur.m) onToken(reply);
      settle();
      show(cur.m, cur.raw.trim());
      cur.m.removeAttribute("aria-busy");
      if (svc.note) {
        const tag = el("span", "stopped-tag", t(svc.note === "cut" ? "Answer cut off" : svc.note === "nomodel" ? "Built-in answer · AI model not connected" : "Quick answer · AI model unavailable"));
        tag.title = t(svc.note === "cut" ? "The AI model stopped before finishing. Ask again for a full answer."
          : svc.note === "nomodel" ? "This page found no AI model when it checked, so this is WealthGenix's built-in answer."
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
      settle();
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
    seq++; live = null; lastChart = null;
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
      if (b.dataset.ask) return ask(b.dataset.ask);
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
  root.ChatUI = { init, open, close, setReport, ask, thinking: thinkingCard, keepInView, stop: stopReply, clear: clearChat, refreshStatus, get busy() { return busy; }, get service() { return svc; } };
})(window);
