/* ==========================================================================
   NJ WealthGenix — Ask WealthGenix chat
   ChatUI       the one chat panel (#chat). It sits in the report, and the
                robot mascot opens it as a bottom sheet (85% height) that
                scales out of the robot. Works before any scan has run.
                Several chats can run in it side by side, each with its own
                log, context and answer: chats.js keeps, lists and saves them.
   ========================================================================== */
(function (root) {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const L = () => root.I18N, t = s => (L() ? L().t(s) : s), f = (k, v) => (L() ? L().f(k, v) : k);

  // ---------------------------------------------------------- UI
  const R = () => root.Mascot;
  let ai, C, analysis = null; // C: the chats of this panel (chats.js)
  let chat, home, sheet, panel, chips, input, sendBtn, sendLabel, banner, origin = null, opts = {};
  // A chat's run is the answer on its way: { ctrl, q, voice, wait, m, raw, shown, raf }.
  const busy = () => !!(C && C.active && C.active.run);
  const front = c => C.active === c; // the chat on screen: only it moves the robot and is read out
  const mood = (c, s) => { if (front(c)) R().setState(s); };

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
  function scrollEnd(log) { log.scrollTop = log.scrollHeight; }
  function addMsg(log, who, text) { const d = el("div", "msg " + who, text); log.appendChild(d); scrollEnd(log); return d; }
  function addNote(log, text) { const d = el("div", "chat-note", text); log.appendChild(d); scrollEnd(log); return d; }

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
  function thinkingSteps(q, lastChart) {
    const AI = root.XRayAI || {};
    const ew = !!(root.NJRoles && root.NJRoles.role === "ewealth");
    const CC = root.XRayCharts, cr = CC && CC.detect(q, { last: lastChart });
    if (cr) {
      const live = ["top", "index"].includes(cr.metric);
      return ["Understanding your question…", live ? "Fetching live AMFI data…" : ew ? "Reading your holdings…" : analysis ? "Reading your funds…" : "Looking up the facts…", "Drawing your chart…"];
    }
    const mine = AI.isPersonal ? AI.isPersonal(q, analysis) : /\bmy\b/i.test(q);
    const steps = ["Understanding your question…"];
    if (ew && mine) steps.push("Opening your NJ account…", "Reading your holdings…");
    else if (analysis && mine) steps.push("Reading your funds…");
    if (mine && (analysis || ew)) {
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
    const box = target;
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
  const typing = (c, q) => thinkingCard(q, c.log, thinkingSteps(q, c.lastChart));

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

  function greet(c) {
    if (analysis) addMsg(c.log, "bot", f("chat.hi", { n: analysis.investor.name.split(" ")[0] }));
    else addMsg(c.log, "bot", f("gen.hi"));
  }
  // Which scan a question was asked about, so a chat says when that changes.
  const scanOf = a => (a ? `${a.investor.name}|${Math.round(a.totals.value)}` : "");
  function noteScan(c, scan, before) {
    if (scan && before != null && scan !== before && c.noted !== scan) addNote(c.log, f("chat.loaded", { n: scan.slice(0, scan.lastIndexOf("|")) }));
    c.noted = scan;
  }
  const lastScan = c => { const q = c.items.filter(m => m.role === "user").pop(); return q ? q.scan || "" : null; };
  // A saved message back on screen.
  function draw(c, m, before, after) {
    if (m.role === "user") {
      noteScan(c, m.scan || "", before ? c.drawn || "" : null); c.drawn = m.scan || "";
      addMsg(c.log, "me", m.content);
      if (!after || after.re !== m.id) unanswered(c, m, !after);
      return;
    }
    const d = addMsg(c.log, "bot", ""); show(d, m.content);
    if (m.chart && root.XRayCharts) root.XRayCharts.render(d, m.chart, m.lang || "en");
    if (m.mark) mark(d, m.mark);
  }
  function mark(d, kind) {
    const tag = el("span", "stopped-tag", t(kind === "cut" ? "Answer cut off" : "Stopped"));
    if (kind === "cut") tag.title = t("The AI model stopped before finishing. Ask again for a full answer.");
    d.appendChild(tag);
  }
  // The page was closed before the answer came.
  function unanswered(c, m, last) {
    const d = el("div", "msg bot err"); d.appendChild(el("span", "", t("This question was not answered.")));
    if (last) retryButton(c, m, d);
    c.log.appendChild(d);
  }
  function retryButton(c, m, d) {
    const rb = el("button", "retry", t("Retry")); rb.type = "button";
    rb.onclick = () => { d.remove(); ask(m.content, { again: m, chat: c }); };
    d.appendChild(rb);
  }

  // While a reply is coming, the send button turns into Stop. Typing a new
  // question turns it back into Send: sending then stops the current reply
  // and asks the new question (Enter does the same).
  function syncButton() {
    const stopMode = busy() && !input.value.trim();
    sendBtn.classList.toggle("is-stop", stopMode);
    sendBtn.type = stopMode ? "button" : "submit";
    sendLabel.textContent = t(stopMode ? "Stop" : "Send");
    sendBtn.setAttribute("aria-label", t(stopMode ? "Stop generating" : "Send"));
    sendBtn.title = t(stopMode ? "Stop generating" : "Send");
    chat.classList.toggle("is-busy", busy());
  }
  function setRun(c, run) {
    c.run = run;
    c.log.setAttribute("aria-busy", run ? "true" : "false");
    C.state(c); syncButton();
  }

  // Ends a chat's reply: keeps what had arrived, marked as stopped, so a follow-up
  // question still has its context. With nothing arrived the question has no answer
  // and is left out of the context.
  function stopReply(c = C.active) {
    const run = c && c.run;
    if (!run) return;
    setRun(c, null); // the ask() in progress must not touch the chat any more
    run.ctrl.abort();
    if (run.raf) cancelAnimationFrame(run.raf);
    if (run.wait) run.wait.remove();
    if (run.m) run.m.classList.remove("streaming");
    const text = run.raw.trim();
    if (run.m && text) {
      show(run.m, text);
      run.m.removeAttribute("aria-busy");
      mark(run.m, "stopped");
      if (!c.deleted) C.add(c, { role: "assistant", content: text, re: run.q.id, mark: "stopped" });
    } else {
      if (run.m) run.m.remove();
      addNote(c.log, t("Stopped"));
    }
    mood(c, "idle");
  }

  // ---------------------------------------------------------- charts
  // "Bar graph of my profit each year", "pie of my asset mix"... are drawn
  // here from the scan / NJ records / AMFI data (js/chatcharts.js); the AI
  // model writes the answer text around the chart from its figures.
  async function chartContext(analysis) {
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
    } else ctx.analysis = analysis;
    return ctx;
  }
  // o: { again: the question to ask again, chat, voice: asked by voice }
  async function ask(q, o = {}) {
    q = (q || "").trim();
    if (root.XRayLimit) q = root.XRayLimit.clip(q).trim();
    if (!q) return;
    const c = o.chat || C.active, log = c.log;
    C.closeHistory();
    if (c.run) stopReply(c); // a new question while this chat is answering: stop it, then ask. Other chats go on.
    log.querySelectorAll(".msg.err .retry").forEach(x => x.remove()); // only the latest question can be retried
    log.querySelectorAll(".msg.err").forEach(x => x.remove());
    const scan = scanOf(analysis), about = analysis, lang = (root.XRayVoice && root.XRayVoice.askLang()) || (L() ? L().lang : "en");
    const earlier = C.context(c);
    let msg = o.again;
    if (!msg) { msg = C.add(c, { role: "user", content: q, ...(scan ? { scan } : {}) }); addMsg(log, "me", q); }
    const cur = { ctrl: new AbortController(), q: msg, voice: !!o.voice, wait: null, m: null, raw: "", shown: 0, raf: 0 };
    setRun(c, cur);
    mood(c, "thinking");
    const mine = () => c.run === cur;
    let release = null, queued = null, cutOff = false;
    try {
      // NJ's AI server is shared: a few answers at once per visitor, the next ones wait.
      release = await root.WGChats.slot(cur.ctrl.signal, () => { queued = addNote(log, t("Waiting for your other chats. This one starts next.")); });
      if (queued) queued.remove();
      if (!mine()) return;
      const wait = cur.wait = typing(c, q);
      // "Show my portfolio as a pie chart": the app draws the chart from the data
      // (js/chatcharts.js), and the AI model writes the answer from the chart's
      // figures. No model, no answer and no chart.
      const CC = root.XRayCharts, creq = CC && CC.detect(q, { last: c.lastChart });
      let chart = null, sendText = q;
      if (creq) {
        try {
          const ctx = await chartContext(about);
          if (!mine()) return;
          const res = await CC.answer(creq, ctx);
          if (!mine()) return;
          c.lastChart = { ...creq, metric: res.metric && res.metric !== "overview" ? res.metric : creq.metric };
          if (res.charts.length) { chart = { res, lang: ctx.lang }; sendText = q + CC.modelNote(res); }
        } catch (e) { console.warn("[WealthGenix] chart data failed", e); }
      }
      // Smooth reveal: tokens arrive in bursts, so the text on screen catches up
      // at a steady pace (faster when far behind) instead of jumping.
      const paint = () => {
        cur.raf = 0;
        if (!mine() || !cur.m) return;
        const behind = cur.raw.length - cur.shown;
        if (behind <= 0) return;
        cur.shown += reduced() ? behind : Math.max(2, Math.ceil(behind / 6));
        const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 90;
        show(cur.m, cur.raw.slice(0, cur.shown)); if (atEnd) scrollEnd(log);
        if (cur.shown < cur.raw.length) cur.raf = requestAnimationFrame(paint);
      };
      const onToken = piece => {
        if (!mine()) return;
        if (!cur.m) {
          cur.m = addMsg(log, "bot streaming", "");
          if (wait.isConnected) log.insertBefore(cur.m, wait); // the answer takes the card's place as it folds away
          wait.remove(); cur.m.setAttribute("aria-busy", "true"); mood(c, "talking");
        }
        cur.raw += piece;
        if (!cur.raf) cur.raf = requestAnimationFrame(paint);
      };
      const settle = cur.settle = () => { if (cur.raf) cancelAnimationFrame(cur.raf); cur.raf = 0; cur.shown = cur.raw.length; if (cur.m) cur.m.classList.remove("streaming"); };
      const reply = await ai.chatStream(about, [...earlier, { role: "user", content: sendText }].slice(-12), lang, onToken,
        { signal: cur.ctrl.signal, onNote: n => { if (mine()) cutOff = n === "cut"; } });
      if (!mine()) return; // stopped or replaced meanwhile
      if (!cur.m) onToken(reply);
      settle();
      show(cur.m, cur.raw.trim());
      cur.m.removeAttribute("aria-busy");
      if (chart) {
        CC.render(cur.m, chart.res, chart.lang);
        msg.model = sendText; msg.saved = false; // the chart's figures stay in the context
      }
      if (cutOff) mark(cur.m, "cut");
      C.add(c, { role: "assistant", content: cur.raw.trim(), re: msg.id, ...(cutOff ? { mark: "cut" } : {}), ...(chart ? { chart: { charts: chart.res.charts, notes: chart.res.notes }, lang: chart.lang } : {}) });
      mood(c, "happy");
      if (root.XRayVoice && cur.voice && front(c)) root.XRayVoice.answered("general", cur.raw.trim()); // asked by voice: read it out
      // A reply that suggests an NJ partner gets direct actions: call the
      // advisor now (their number) or book a free call.
      const adv = root.NJAdvisor && root.NJAdvisor.contact();
      if (adv && /\b(advis[oe]r|partner)s?\b|सलाहकार|पार्टनर|સલાહકાર|પાર્ટનર/i.test(cur.m.textContent)) {
        const row = el("div", "msg-actions");
        if (adv.phone) {
          const call = el("a", "chip-cta msg-cta", `📞 ${t("Call now")} · ${root.NJAdvisor.phoneLabel(adv.phone)}`);
          call.href = "tel:" + adv.phone.replace(/\s/g, ""); call.title = adv.name; row.appendChild(call);
        }
        if (analysis) { const b = el("button", "chip-cta msg-cta", t("Book a free call")); b.type = "button"; b.setAttribute("data-lead", ""); row.appendChild(b); }
        if (row.childNodes.length) { log.appendChild(row); scrollEnd(log); }
      }
      // Before a scan, a portfolio question gets a button to start one.
      if (!analysis && !(root.NJRoles && root.NJRoles.role === "ewealth") && root.XRayAI.isPersonal(q, null)) {
        const b = el("button", "chip-cta msg-cta", t("Scan your portfolio")); b.type = "button"; b.dataset.action = "scan";
        log.appendChild(b); scrollEnd(log);
      }
    } catch (e) {
      if (!mine() || (e && e.name === "AbortError")) return;
      if (cur.settle) cur.settle();
      console.warn("[WealthGenix] chat failed", e);
      if (cur.wait) cur.wait.remove();
      if (cur.m) cur.m.remove();
      mood(c, "error");
      const err = el("div", "msg bot err");
      const why = e && e.offline ? "You're offline. Answers will work again when you're back online."
        : e && e.timeout ? "The AI server is taking too long to answer. Try again in a moment."
        : "The AI server is not responding right now, so I can't answer. Please try again in a moment.";
      err.appendChild(el("span", "", t(why)));
      retryButton(c, msg, err);
      log.appendChild(err); scrollEnd(log);
      if (root.XRayVoice && cur.voice && front(c)) root.XRayVoice.answered("general", t(why), true);
    } finally {
      if (release) release();
      if (queued) queued.remove();
      if (cur.wait) cur.wait.remove();
      if (mine()) setRun(c, null);
    }
  }

  // Called by the app when a report is shown (also on re-render after a
  // language switch: same analysis, so only the chips and header update).
  function setReport(a, { chipList, model } = {}) {
    $("#chatModel").textContent = model;
    if (a !== analysis) {
      analysis = a;
      C.all().forEach(c => { // a chat that has started keeps its place, and says that the scan is another one
        if (c.items.length) noteScan(c, scanOf(a), lastScan(c));
        else { c.log.innerHTML = ""; greet(c); }
      });
    }
    setChips(chipList.map(label => ({ label })));
  }

  // ---------------------------------------------------------- where chats are saved
  // General app: in the account when logged in, else in this browser only.
  // Client app: on NJ's server, under the client of the NJ E-Wealth session.
  let njSession = null;
  function backend() {
    const W = root.WGChats, acc = root.WGAccount, nj = root.NJRoles;
    if (nj && nj.role === "ewealth") return W.server("nj", async (method, path, body) => {
      if (!await (njSession = njSession || nj.ensureSession().catch(() => null))) throw new Error("no session");
      return nj.api("api/nj/chats" + path, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
    });
    return acc && acc.loggedIn ? W.server("account", (method, path, body) => acc.request("/chats" + path, { method, body })) : W.device;
  }
  const quiet = () => { if (root.XRayVoice) root.XRayVoice.stop("general"); };

  // ---------------------------------------------------------- sheet
  function trapFocus(e) {
    if (e.key === "Escape") { e.preventDefault(); return C.closeHistory() ? undefined : close(); }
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
    setTimeout(() => { scrollEnd(C.active.log); input.focus({ preventScroll: true }); }, reduced() ? 0 : 260);
  }
  function close() {
    if (sheet.hidden) return;
    if (root.XRayVoice) root.XRayVoice.stop("general");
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
    ai = o.ai || root.XRayAI;
    chat = $("#chat"); chips = $("#chatChips"); input = $("#chatInput");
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
      if (!v) { if (busy()) stopReply(); return; }
      input.value = ""; ask(v);
    });
    // In Stop mode the button is type=button, so the click does not submit.
    sendBtn.addEventListener("click", () => { if (sendBtn.classList.contains("is-stop")) { if (root.XRayVoice) root.XRayVoice.stop("general"); stopReply(); input.focus({ preventScroll: true }); } });
    // Voice bot: a mic in the same form; spoken questions go through ask().
    if (root.XRayLimit) root.XRayLimit.attach(input, $("#chatForm"));
    if (root.XRayVoice) root.XRayVoice.attach({ id: "general", form: $("#chatForm"), input, before: sendBtn, ask: q => ask(q, { voice: true }), stop: () => stopReply(), mascot: R });
    chat.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.action === "scan") return goScan();
      if (b.dataset.ask) return ask(b.dataset.ask);
      if (b.parentElement === chips) ask(b.textContent);
    });
    input.addEventListener("input", () => { R().listen(); syncButton(); });
    bot.addEventListener("click", () => { if (!busy()) R().poke(); });
    $("#chatClose").addEventListener("click", close);
    sheet.addEventListener("click", e => { if (e.target.hasAttribute("data-sheet-close")) close(); });
    addEventListener("online", updateOnline); addEventListener("offline", updateOnline);
    // Language switch: refresh the general chips (report chips are redrawn by the app).
    addEventListener("xray:lang", () => { if (!analysis) setChips(generalChips()); syncButton(); });

    $("#chatModel").textContent = t("AI analyst · demo mode");
    C = new root.WGChats.Chats({
      name: "ask", panel: chat, log: $("#chatLog"), newBtn: $("#chatNew"), historyBtn: $("#chatHistory"), backend, greet, draw,
      left: quiet, stop: stopReply,
      shown(c, changed) {
        syncButton();
        if (!changed) return;
        R().setState(c.run ? (c.run.m ? "talking" : "thinking") : "idle");
        if (c.items.length) noteScan(c, scanOf(analysis) || c.noted || "", lastScan(c));
        if (chat.contains(document.activeElement) && matchMedia("(hover: hover)").matches) input.focus({ preventScroll: true });
      },
    });
    C.scope("");
    // Logged in: the chats of this visit move into the account. Logged out: nothing stays on the page.
    document.addEventListener("wg:session", e => C.switchUser(e.detail.on));
    document.addEventListener("wg:logout", () => {
      analysis = null;
      C.all().forEach(c => { if (!c.items.length) { c.log.innerHTML = ""; greet(c); } });
      setChips(generalChips()); refreshStatus();
    });
    setChips(generalChips()); syncButton();
  }
  function refreshStatus() {
    const s = root.XRayAI.status;
    if (!analysis) $("#chatModel").textContent = s.live ? f("powered.by", { m: s.model }) : t("AI analyst · demo mode");
    updateOnline();
  }

  root.ChatUI = { init, open, close, setReport, ask: q => ask(q), thinking: thinkingCard, keepInView, stop: () => stopReply(), refreshStatus, get busy() { return busy(); } };
})(window);
