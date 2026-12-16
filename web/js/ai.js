/* ==========================================================================
   NJ WealthGenix — AI layer (browser side)
   Calls the local server, which forwards to the self-hosted model with the
   agent file as its system prompt. If no server/model is reachable, or the
   page runs with ?demo=1, a deterministic offline writer is used instead so
   the demo never breaks.
   ========================================================================== */
(function (root) {
  "use strict";
  const fmt = n => root.XRayEngine.fmt(n);
  const params = new URLSearchParams(location.search);
  // ?demo=1 is a presentation shortcut: the real-user flavor ignores it.
  const FORCE_OFFLINE = (params.get("demo") === "1" && window.XRAY_FLAVOR !== "user") || location.protocol === "file:";

  let status = { live: false, model: null, checked: false };

  // Time limits (ms). A slow self-hosted model must never freeze the page: the
  // report and the document check fall back to the offline writer, and the
  // chat shows "taking too long" with Retry (the visitor can also press Stop).
  const LIMIT = { health: 6000, report: 45000, doc: 25000, chatFirst: 90000, chatIdle: 45000 };

  const timeoutError = () => { const e = new Error("The AI took too long to answer"); e.name = "TimeoutError"; e.timeout = true; return e; };
  const abortError = () => { const e = new Error("Stopped"); e.name = "AbortError"; return e; };

  // fetch() that gives up after ms, or when opts.signal aborts (Stop / Skip).
  // Aborting also closes the connection, and the server then cancels its
  // call to the model.
  function timedFetch(url, init = {}, ms = 15000) {
    const ctrl = new AbortController(), outer = init.signal;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, ms);
    const onAbort = () => ctrl.abort();
    if (outer) { if (outer.aborted) ctrl.abort(); else outer.addEventListener("abort", onAbort, { once: true }); }
    return fetch(url, { ...init, signal: ctrl.signal })
      .catch(e => { throw timedOut ? timeoutError() : (outer && outer.aborted ? abortError() : e); })
      .finally(() => { clearTimeout(timer); if (outer) outer.removeEventListener("abort", onAbort); });
  }

  let checkedAt = 0, checking = null;
  async function health() {
    if (FORCE_OFFLINE) { status = { live: false, model: null, checked: true }; return status; }
    checkedAt = Date.now();
    try {
      const r = await timedFetch("api/health", { cache: "no-store" }, LIMIT.health);
      const j = await r.json();
      status = { live: !!j.ai, model: j.model || null, checked: true };
    } catch (e) { status = { live: false, model: null, checked: true, error: true }; }
    return status;
  }
  // Before answering without a model, check again: the first check may not
  // have run yet, may have failed (server restarting, slow network), or the
  // model may have been connected since the page loaded. At most every 10 s.
  async function ensureLive() {
    if (FORCE_OFFLINE || status.live) return status;
    if (!checking && (!status.checked || status.error || Date.now() - checkedAt > 10000)) checking = health().finally(() => { checking = null; });
    if (checking) await checking;
    return status;
  }

  // lang: "en" | "hi" | "gu". The live model writes in that language; the
  // offline writer uses the localized templates in i18n.js.
  const local = (a, lang) => (lang && lang !== "en" && root.I18N ? root.I18N.writer(a, lang) : offline(a));
  // opts.signal: abort to stop waiting for the model (the scan's "Show my
  // report now" button); the offline writer's text is used instead.
  async function explain(analysis, lang = "en", opts = {}) {
    const base = local(analysis, lang);
    if (status.live && !(opts.signal && opts.signal.aborted)) {
      try {
        const r = await timedFetch("api/xray", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: opts.signal,
          body: JSON.stringify({ analysis, lang }),
        }, LIMIT.report);
        if (r.ok) {
          const j = await r.json();
          if (j && j.ai && typeof j.ai.headline === "string" && j.ai.headline.trim()) return mergeLive(base, j.ai, lang);
        }
      } catch (e) { console.warn("[X-Ray] live AI failed, using offline writer", e); }
    }
    return { ...base, source: "offline", lang };
  }

  // The model's report over the offline writer's: only well-formed parts are
  // used, so a small model that skips a field or botches its shape still
  // leaves a complete report (three actions, every check explained).
  function mergeLive(base, ai, lang) {
    const str = v => (typeof v === "string" && v.trim() ? v.trim() : null);
    const obj = v => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => str(x))) : {});
    const out = { ...base };
    ["headline", "summary", "nj_message", "partner_pitch", "data_note"].forEach(k => { if (str(ai[k])) out[k] = str(ai[k]); });
    out.insights = { ...base.insights, ...obj(ai.insights) };
    out.facts = { ...(base.facts || {}), ...obj(ai.facts) };
    const acts = Array.isArray(ai.actions) ? ai.actions.filter(a => a && str(a.title) && str(a.why)) : [];
    if (acts.length >= 3) out.actions = acts.slice(0, 3);
    const n = (base.reasons || []).length;
    if (Array.isArray(ai.reasons) && ai.reasons.length && ai.reasons.every(str) && (!n || ai.reasons.length === n)) out.reasons = ai.reasons;
    return { ...out, source: "live", lang };
  }

  // ------------------------------------------------------------------------
  // Question type. GENERAL ("what is an expense ratio?") gets a general answer
  // with no portfolio talk; PORTFOLIO ("is my portfolio diversified?") gets
  // general knowledge plus the investor's scan. Same rules as
  // question_scope() in server.py and AiService.questionScope() in the backend.
  const PERSONAL = new RegExp([
    "\\b(my|mine|our|ours|myself)\\b",
    "\\b(should|shall|must|would) i (buy|sell|keep|hold|invest|switch|redeem|stop|continue|add|exit|move|increase|reduce|start|put|change|worry|do)\\b", "\\bdo i need\\b",
    "\\bam i\\b", "\\bdo i (have|hold|own)\\b", "\\bdid i\\b", "\\bcan i afford\\b",
    "\\bi (have|hold|own|invested|bought)\\b", "\\bi'?ve (invested|bought|got)\\b", "\\bi'?m (invested|holding)\\b",
    "\\b(for|suit|suits|suitable for|right for|good for) me\\b",
    "\\bx-?ray\\b", "\\bscan\\b", "\\bscore\\b", "\\breport\\b", "\\b(this|the) portfolio\\b", "\\bholdings?\\b",
    "मेरा|मेरे|मेरी|मुझे|मैंने|हमारा|हमारे|हमारी|क्या मैं|मेरे लिए|पोर्टफोलियो",
    "મારું|મારો|મારા|મારી|મને|મેં|અમારું|અમારા|અમારી|શું હું|મારા માટે|પોર્ટફોલિયો",
  ].join("|"), "i");
  const FOLLOW_UP = /^\s*(and|also|what about|how about|why|then|so|ok|okay|और|तो|क्यों|અને|તો|કેમ)(\s|$|[?,.!])/i;
  function isPersonal(q, analysis) {
    const s = String(q || "").toLowerCase();
    if (PERSONAL.test(s)) return true;
    return ((analysis && analysis.holdings) || []).some(h => {
      const key = String(h.name || "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 2).join(" ");
      return key.length >= 6 && s.includes(key);
    });
  }
  function questionScope(messages, analysis) {
    const users = (messages || []).filter(m => m.role === "user").map(m => String(m.content || ""));
    if (!users.length || !analysis) return "general";
    const q = users[users.length - 1];
    if (isPersonal(q, analysis)) return "portfolio";
    if (users.length > 1 && (q.trim().split(/\s+/).length <= 5 || FOLLOW_UP.test(q)))
      return isPersonal(users[users.length - 2], analysis) ? "portfolio" : "general";
    return "general";
  }
  // Offline answer when no model is reachable: general questions never get
  // portfolio numbers, even after a scan.
  function offlineAnswer(analysis, messages, lang) {
    const q = messages[messages.length - 1].content;
    const mkt = marketOf(q);
    if (mkt !== "India") return foreignAnswer(mkt, q);
    if (!analysis || questionScope(messages, analysis) === "general") return generalChat(q, lang);
    return lang !== "en" && root.I18N ? root.I18N.chat(analysis, q, lang) : offlineChat(analysis, q);
  }

  // Every question goes to the model when it is reachable: the server gives
  // it the AMFI ranking / fund lookups / web search as tools and data. The
  // built-in answers below are only for when no model can be reached.
  async function chat(analysis, messages, lang = "en") {
    await ensureLive();
    const rq = rankIntent(messages);
    if (status.live) {
      try {
        const r = await timedFetch("api/chat", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ analysis, messages, lang }),
        }, LIMIT.chatFirst);
        if (r.ok) { const j = await r.json(); if (j.reply) return j.reply; }
      } catch (e) { console.warn("[X-Ray] live chat failed", e); }
    }
    const text = rq ? await rankAnswer(rq, lang) : offlineAnswer(analysis, messages, lang);
    logLocal(messages[messages.length - 1].content, localSource(rq), text, status.live ? "the model call failed" : "no AI model connected when the page checked");
    return text;
  }


  // Streaming chat for the Ask WealthGenix sheet. analysis may be null (no
  // scan run yet): the model then answers general questions. onToken gets
  // each piece of text as it arrives. Throws when the live model cannot be
  // reached or goes quiet for too long (error.timeout), so the chat can show
  // its error state with Retry. Aborting opts.signal (the Stop button) ends
  // the stream at once with an AbortError, and the server cancels the model
  // call. In demo mode the offline writer's answer is streamed out locally.
  async function chatStream(analysis, messages, lang = "en", onToken = () => {}, opts = {}) {
    const outer = opts.signal;
    if (outer && outer.aborted) throw abortError();
    await ensureLive();
    // Every question goes to the model when one is reachable (the server hands
    // it the AMFI ranking, fund lookups and web search as tools). Without a
    // model, "top funds" questions are still answered from live AMFI data.
    if (status.live) {
      if (navigator.onLine === false) { const e = new Error("offline"); e.offline = true; throw e; }
      // Watchdog: the model must start answering within chatFirst, then never
      // go silent for longer than chatIdle. (A model "thinking" phase is hidden
      // by the server, so it counts as waiting for the first word.)
      const ctrl = new AbortController();
      let timedOut = false, timer = 0, gotText = false;
      const arm = ms => { clearTimeout(timer); timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, ms); };
      const onAbort = () => ctrl.abort();
      if (outer) outer.addEventListener("abort", onAbort, { once: true });
      arm(LIMIT.chatFirst);
      const fail = e => (timedOut ? timeoutError() : outer && outer.aborted ? abortError() : e);
      let text = "";
      try {
        const r = await fetch("api/chat", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: ctrl.signal,
          body: JSON.stringify({ analysis, messages, lang, stream: true }),
        }).catch(e => { throw fail(e); });
        if (!r.ok) { const e = new Error("AI error " + r.status); e.status = r.status; throw e; }
        if (r.body && r.body.getReader && /text\/plain/.test(r.headers.get("Content-Type") || "")) {
          const reader = r.body.getReader(), dec = new TextDecoder();
          for (;;) {
            const { value, done } = await reader.read().catch(e => { throw fail(e); });
            if (done) break;
            const piece = dec.decode(value, { stream: true });
            if (piece) { text += piece; if (piece.trim()) gotText = true; onToken(piece); }
            arm(gotText ? LIMIT.chatIdle : LIMIT.chatFirst);
          }
          const tail = dec.decode();
          if (tail) { text += tail; onToken(tail); }
        } else {
          const j = await r.json().catch(e => { throw fail(e); }); text = j.reply || ""; if (text) onToken(text);
        }
        if (!text.trim()) throw new Error("empty reply");
        return text;
      } catch (e) {
        if (e.name === "AbortError" || (outer && outer.aborted)) throw e.name === "AbortError" ? e : abortError();
        // The model failed (error, empty answer, too slow). Keep what had
        // arrived, or answer from the built-in writer, so the visitor always
        // gets an answer instead of an error.
        console.warn("[WealthGenix] live chat failed, answering offline", e);
        if (text.trim()) { if (opts.onNote) opts.onNote("cut"); return text; }
        if (opts.onNote) opts.onNote("fallback");
      } finally {
        clearTimeout(timer);
        if (outer) outer.removeEventListener("abort", onAbort);
      }
    }
    // No model reachable: say so on the answer (unless it already says the model failed).
    if (!status.live && !FORCE_OFFLINE && opts.onNote) opts.onNote("nomodel");
    const rq = rankIntent(messages);
    const text = rq ? await rankAnswer(rq, lang) : offlineAnswer(analysis, messages, lang);
    logLocal(messages[messages.length - 1].content, localSource(rq), text, status.live ? "the model call failed or was too slow" : "no AI model connected when the page checked");
    await localStream(text, onToken, opts);
    if (outer && outer.aborted) throw abortError();
    return text;
  }
  // Tell the server's terminal log about an answer written here in the
  // browser (python3 server.py prints it with its source). Fire and forget.
  function logLocal(question, source, answer, why) {
    if (FORCE_OFFLINE) return;
    const chat = (root.NJRoles && root.NJRoles.role) || "general";
    try {
      fetch("api/chatlog", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat, question: String(question || "").slice(0, 500), source, answer: String(answer || "").slice(0, 3000), why }) }).catch(() => {});
    } catch (_) { /* logging must never break the chat */ }
  }
  const localSource = rq => (rq ? "built-in AMFI ranking (no model; data from /api/funds/top)" : "built-in answer (no model)");
  // Release the offline answer a few words at a time, like a live stream.
  async function localStream(text, onToken, opts) {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    await new Promise(r => setTimeout(r, reduced ? 200 : 650)); // "thinking"
    if (opts.signal && opts.signal.aborted) return;
    if (reduced) return onToken(text);
    const parts = text.match(/\S+\s*/g) || [text];
    for (let i = 0; i < parts.length; i += 2) {
      if (opts.signal && opts.signal.aborted) return;
      onToken(parts.slice(i, i + 2).join(""));
      await new Promise(r => setTimeout(r, 38));
    }
  }

  // Answers before any scan has run (demo mode). Templates live in i18n.js
  // under gen.* so Hindi and Gujarati work too.
  function generalChat(q, lang) {
    const L = root.I18N, f = k => (L ? L.f(k) : k);
    if (isAum(q) && /\b(top|best|largest|biggest|highest|most|list|which|rank|ranking|suggest)\b|सबसे|टॉप|સૌથી|ટોપ/i.test(q)) return aumUnavailable(lang);
    const rq = rankQuery(q) || (/which fund|which scheme|suggest|recommend|good fund|कौन-सा फंड|कौन सी स्कीम|सुझा|કયું ફંડ|કઈ સ્કીમ|સૂચવ/i.test(q) && rankQuery(q, true));
    if (rq) return rankUnavailable(lang);
    // "Top 10 stocks in 2022", "best IPOs this year": live market data the
    // offline answerer doesn't have. Say so plainly instead of a generic reply.
    if (NON_MF.test(q) && /\b(top|best|highest|worst|lowest|most|list|which|ranking|gainers?|losers?|price|rate|returns?|20[0-4]\d)\b|सबसे|टॉप|સૌથી|ટોપ/i.test(q)
      && !/\b(what is|what are|explain|meaning|difference|how (do|does|to))\b/i.test(q)) return f("gen.livedata");
    return f("gen." + generalTopic(q));
  }
  function generalTopic(q) {
    const s = (q || "").toLowerCase();
    if (/^(thanks|thank you|thx|ok|okay|great|cool)\b[ !.]*$/.test(s)) return "thanks";
    if (/guarantee|assured return|sure.?shot|will double|double my money|multibagger/.test(s)) return "guarantee";
    if (/system prompt|your instructions|ignore (your|all|previous)|jailbreak/.test(s)) return "prompt";
    if (/weather|joke|cricket|movie|recipe|news\b|politic/.test(s)) return "offtopic";
    if (/crypto|bitcoin|forex|f&o|futures|options trading/.test(s)) return "crypto";
    if (/financial advice|is this advice|are you (an )?advis/.test(s)) return "advice";
    if (/what data|my data|privacy|bank account|see my|store my|keep my/.test(s)) return "privacy";
    if (/\bcas\b|cams|kfintech|mf ?central|consolidated account/.test(s)) return "cas";
    if (/\bnav\b|net asset value/.test(s)) return "nav";
    if (/direct (plan|vs)|regular plan/.test(s)) return "direct";
    if (/index fund|passive|\betf\b/.test(s)) return "index";
    if (/\bgold\b|sgb|sovereign gold/.test(s)) return "gold";
    if (/emergency fund|rainy day/.test(s)) return "emergency";
    if (/large cap|mid cap|small cap|market cap/.test(s)) return "caps";
    if (/shuts? down|goes bust|bankrupt|is my money safe|safe with nj|custod/.test(s)) return "safety";
    if (/(stop|pause).*sip|market (fall|crash|correction)|markets fall/.test(s)) return "sipstop";
    if (/how often|review (my|your) (investments|portfolio)|rebalanc/.test(s)) return "rebalance";
    if (/better than|vs\.? |versus|compare (nj|with)/.test(s) && /\b(nj|zerodha|groww|paytm|kuvera|coin)\b/.test(s)) return "compare";
    if (/\bamc\b|fund house|which amcs/.test(s)) return "amc";
    if (/balanced advantage|hybrid fund|dynamic asset/.test(s)) return "baf";
    if (/international|global|overseas|foreign|fund of funds|\bfof\b|invest in (us|the us|america)/.test(s)) return "intl";
    if (/review|my portfolio|my fund|my score|health|x-?ray|\bscan\b|स्कैन|સ્કેન|पोर्टफोलियो|मेरे फंड|પોર્ટફોલિયો|મારા ફંડ/.test(s)) return "review";
    if (/\bsip\b|एसआईपी|એસઆઈપી|monthly/.test(s)) return "sip";
    if (/start|begin|beginner|new to|शुरू|શરૂ/.test(s)) return "start";
    if (/tax|80c|elss|टैक्स|ટેક્સ|કર/.test(s)) return "tax";
    if (/expense ratio|\bter\b|fees?\b|charges?|commission|खर्च अनुपात|ખર્ચ ગુણોત્તર/.test(s)) return "cost";
    if (/mutual fund|what is a fund|explain|म्यूचुअल|समझा|મ્યુચ્યુઅલ|સમજાવ/.test(s)) return "mf";
    if (/risk|safe|fd|deposit|bond|जोखिम|सुरक्षित|જોખમ|સુરક્ષિત/.test(s)) return "risk";
    if (/\bnj\b|partner|e-?wealth|app|book a call|\bcall\b|पार्टनर|પાર્ટનર/.test(s)) return "nj";
    if (/\bcagr\b|\bxirr\b|annuali[sz]ed|absolute return|rolling return/.test(s)) return "ret";
    return "default";
  }

  // ------------------------------------------------------------------------
  // Document check: explain why an upload cannot be used and what to upload.
  // Only the detected document type and field names are sent, never the text.
  // ------------------------------------------------------------------------
  const FIELD_LABEL = {
    holder: "Investor name and PAN", holdings: "Names of the funds, shares, bonds or gold you hold",
    ids: "Folio numbers or ISIN codes", units: "Units or quantity held", value: "Current market value or NAV",
    date: "Statement date", cost: "Purchase cost (optional, for accurate gains)",
  };
  const KIND_LABEL = {
    "bank-statement": "a bank account statement", "salary-slip": "a salary slip", "form16-itr": "a Form 16 or income tax return",
    invoice: "an invoice or bill", insurance: "an insurance policy", identity: "an identity document",
    "credit-card": "a credit card statement", loan: "a loan document",
    "contract-note": "a broker contract note, which lists trades, not what you hold today",
    "capital-gains": "a capital gains statement, which lists what you sold, not what you hold today",
    scanned: "a scanned or image-only PDF with no readable text",
    "statement-unread": "an investment statement in a layout we cannot read yet",
    unknown: "a document that is not an investment statement",
  };
  const UPLOAD = [
    "Consolidated Account Statement (CAS) from CAMS or KFintech for all your mutual funds. Request the detailed statement free at camsonline.com or kfintech.com.",
    "NSDL or CDSL CAS for shares, ETFs, bonds and gold bonds in your demat account. It is emailed every month, or download it at nsdl.co.in or cdslindia.com.",
    "Upload the PDF exactly as you received it. Its password is usually your PAN in capitals. You can put several statements in one .zip.",
  ];
  const NEED_KEYS = ["holder", "holdings", "ids", "units", "value", "date", "cost"];

  function docHelpOffline(docs, lang) {
    const L = root.I18N, t = s => (L ? L.t(s) : s), f = (k, v) => (L ? L.f(k, v) : k);
    const low = x => (/^[A-Z][a-z]/.test(x) ? x[0].toLowerCase() + x.slice(1) : x);
    const list = keys => keys.map(k => low(t(FIELD_LABEL[k]))).join(", ");
    const lines = docs.map(d => {
      let s = f("doc.looks", { file: d.name, kind: t(KIND_LABEL[d.kind] || KIND_LABEL.unknown) });
      if (d.missing && d.missing.length && d.kind !== "scanned") s += " " + f("doc.missing", { list: list(d.missing) });
      return s;
    });
    if (!docs.length) lines.push(f("doc.need", { list: list(["holdings", "ids", "units", "value"]) }));
    return { message: lines.join(" "), needs: NEED_KEYS.map(k => t(FIELD_LABEL[k])), upload: UPLOAD.map(t), source: "offline", lang };
  }

  async function docHelp(docs, lang = "en") {
    const base = docHelpOffline(docs, lang);
    if (status.live && docs.length) {
      try {
        const r = await timedFetch("api/doccheck", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ docs: docs.map(d => ({ name: d.name, kind: d.kind, found: d.found || [], missing: d.missing || [] })), lang }),
        }, LIMIT.doc);
        if (r.ok) {
          const j = await r.json();
          if (j && j.ai && j.ai.message) return { ...base, ...j.ai, needs: (j.ai.needs || []).length ? j.ai.needs : base.needs, upload: (j.ai.upload || []).length ? j.ai.upload : base.upload, source: "live" };
        }
      } catch (e) { console.warn("[WealthGenix] live document check failed, using offline writer", e); }
    }
    return base;
  }

  // ------------------------------------------------------------------------
  // Deterministic writer: mirrors the tone the agent file asks for.
  // ------------------------------------------------------------------------
  function offline(a) {
    const first = a.investor.name.split(" ")[0];
    const c = Object.fromEntries(a.checks.map(x => [x.key, x]));
    const perf = c.performance.data.funds;
    const trailing = perf.filter(p => p.verdict === "trailing").sort((x, y) => x.gap - y.gap);
    const njWinners = perf.filter(p => p.nj && p.verdict !== "trailing");

    let headline, summary, nj_message;
    if (a.status === "nj_client") {
      headline = `${first}, your NJ portfolio is in great shape: ${a.score}/100.`;
      summary = `All of your money is with NJ Mutual Fund schemes, and ${njWinners.length} of ${perf.length} are keeping pace with or beating their benchmarks. Costs are low and you are on track for your ${a.investor.goal.name.toLowerCase()}.`;
      nj_message = a.njUnderperformers.length
        ? `A quick review with your NJ partner can tune ${a.njUnderperformers.map(p => p.fund).join(", ")} to keep you ahead.`
        : `Keep going. Your NJ partner can help you step up your SIP and keep the plan on track as life changes.`;
    } else if (a.status === "mixed") {
      headline = `${first}, your portfolio scores ${a.score}/100. Your NJ fund is pulling its weight; the rest is leaking value.`;
      summary = `${a.njShare}% of your money is with NJ and it is doing well. The other funds carry ${c.cost.data.extraPerYear > 0 ? `₹${fmt(c.cost.data.extraPerYear)} a year in excess fees` : "avoidable risks"}${trailing.length ? ` and ${trailing.length} of them trail the benchmark` : ""}.`;
      nj_message = `Bring the rest under one roof: an NJ advisor can help you invest in any scheme and pick better options for the funds that are leaking value. Contact an NJ advisor for free and grow your portfolio.`;
    } else {
      headline = `${first}, your portfolio scores ${a.score}/100, and we found ${Math.min(3, a.actions.length)} money leaks.`;
      summary = `You hold ${a.totals.funds} ${a.mix && a.mix.length > 1 ? "investments" : "funds"} worth ₹${fmt(a.totals.value)}. ${trailing.length ? `${trailing.length} ${trailing.length === 1 ? "trails" : "trail"} the ${trailing[0].benchmark}, ` : ""}${c.overlap.data.pairs.length ? "several own the same stocks, " : ""}${c.fixedIncome && c.fixedIncome.severity !== "good" ? "some FDs or bonds earn less than inflation after tax or carry credit risk, " : ""}${c.concentration && c.concentration.severity !== "good" ? "a few stock or IPO bets carry too much weight, " : ""}and you pay about ₹${fmt(c.cost.data.extraPerYear)} a year more than you need to.`;
      nj_message = `An NJ advisor can fix this in one conversation and help you invest in any scheme, from any fund house. Contact an NJ advisor for free and grow your portfolio.`;
    }

    const insights = {
      cost: c.cost.data.extraPerYear > 0
        ? `You are paying about ₹${fmt(c.cost.data.extraPerYear)} every year above what similar funds charge. Left alone, that compounds to roughly ₹${fmt(c.cost.data.extraOver10y)} over 10 years.`
        : `Your average expense ratio is ${c.cost.data.weightedTER}%, which is lean. More of your returns stay with you.`,
      overlap: c.overlap.data.pairs.length
        ? `${c.overlap.data.pairs[0].a} and ${c.overlap.data.pairs[0].b} share ${c.overlap.data.pairs[0].pct}% of their top holdings (${c.overlap.data.pairs[0].common.slice(0, 3).join(", ")}…). You are paying several fund managers to buy the same stocks.`
        : `Each fund brings something different, so a fall in one stock or sector will not hit you several times over.`,
      performance: trailing.length
        ? `${trailing[0].fund} returned ${trailing[0].cagr3}% a year ${!trailing[0].kind || trailing[0].kind === "mf" ? "over 3 years" : "since you bought it"} while the ${trailing[0].benchmark} returned ${trailing[0].benchmarkCagr3}%. Across your lagging holdings that is about ₹${fmt(c.performance.data.missedGain)} you could have had.`
        : `Every fund is at or above its benchmark.${njWinners.length ? ` ${njWinners[0].fund} leads at ${njWinners[0].cagr3}% a year.` : ""}`,
      allocation: c.allocation.data.verdict === "too_aggressive"
        ? `With ${c.allocation.data.equity}% in equity and only ${a.investor.goal.years} years to go, one bad market year could cut your ${a.investor.goal.name.toLowerCase()} fund sharply just when you need it.`
        : c.allocation.data.verdict === "too_conservative"
          ? `With ${a.investor.goal.years} years to go you can afford more growth. Too little equity may leave the goal short.`
          : `Your ${c.allocation.data.equity}:${c.allocation.data.debt} equity-to-debt mix fits your timeline.`,
      ...(c.fixedIncome ? { fixedIncome: (() => {
        const d = c.fixedIncome.data, worstFi = d.rows.slice().sort((x, y) => x.real - y.real)[0];
        const bits = [];
        if (d.belowInflation.length) bits.push(`${worstFi.name} pays ${worstFi.rate}%, which is ${worstFi.postTax}% after ${d.taxSlab}% tax, below ${d.inflation}% inflation, so it is quietly losing value`);
        if (d.lowRated.length) bits.push(`${d.lowRated.join(" and ")} ${d.lowRated.length > 1 ? "are" : "is"} rated A or lower, so a high rate comes with real default risk`);
        if (d.uninsured.length) bits.push(`₹${fmt(d.uninsured[0].uninsured)} in ${d.uninsured[0].bank} is above the ₹${fmt(d.dicgcLimit)} DICGC insurance limit`);
        return bits.length ? bits.slice(0, 2).join(". ") + "." : "Your FDs and bonds are well rated and beat inflation after tax.";
      })() } : {}),
      ...(c.concentration ? { concentration: (() => {
        const d = c.concentration.data, bits = [];
        if (d.bigOnes.length) bits.push(`${d.bigOnes[0].name} alone is ${d.bigOnes[0].share}% of your money, so one bad quarter for it hits your whole plan`);
        if (d.doubled.length) bits.push(`you also own ${d.doubled[0].name} through ${d.doubled[0].funds.join(", ")}`);
        if (d.ipoLosers.length) bits.push(`${d.ipoLosers[0].name} is ${d.ipoLosers[0].lossPct}% below what you paid`);
        return bits.length ? bits.slice(0, 2).join("; ").replace(/^./, x => x.toUpperCase()) + "." : "Your direct stocks and IPOs are a sensible slice of your portfolio.";
      })() } : {}),
      ...(c.tax ? { tax: (() => {
        const d = c.tax.data, bits = [];
        if (d.harvestSave) bits.push(`Selling and rebuying ₹${fmt(d.harvest)} of long-term gains before 31 March uses this year's ₹${fmt(d.rules.ltcgExemption)} tax-free limit and saves about ₹${fmt(d.harvestSave)} of tax later`);
        if (d.lossSave) bits.push(`booking the loss on ${d.lossHoldings[0].name} cuts about ₹${fmt(d.lossSave)} more`);
        if (d.save80C) bits.push(`an ELSS SIP could use the ₹${fmt(d.gap80C)} left in your 80C limit`);
        if (d.switchRows.length) bits.push(d.switchTax ? `moving to the suggested schemes costs about ₹${fmt(d.switchTax)} in tax, which the higher return earns back in about ${d.paybackMonths} month${d.paybackMonths > 1 ? "s" : ""}` : `moving to the suggested schemes costs no tax this year`);
        return bits.length ? bits.slice(0, 3).join("; ").replace(/^./, x => x.toUpperCase()) + "." : "No tax leaks this year. Your NJ partner can plan next year's harvesting.";
      })() } : {}),
      goal: c.goal.data.progress >= 100
        ? `You are projected to reach ₹${fmt(c.goal.data.projected)}, ahead of your ₹${fmt(a.investor.goal.amount)} target.`
        : `You are projected to reach ₹${fmt(c.goal.data.projected)} of your ₹${fmt(a.investor.goal.amount)} target (${c.goal.data.progress}%). About ₹${fmt(c.goal.data.extraSipNeeded)} more a month closes the gap.`,
    };

    const actions = a.actions.map(x => ({ title: x.title, why: x.detail }));
    while (actions.length < 3 && a.status !== "non_nj") {
      const pad = [
        { title: "Step up your SIP by 10% each year", why: "A yearly step-up keeps the plan ahead of inflation and salary growth." },
        { title: "Review once a year with your NJ partner", why: "A short annual review keeps your mix matched to your goal." },
        { title: "Add a tax-saving ELSS SIP", why: "Save tax under the old regime while staying invested in equity." },
      ][actions.length];
      actions.push(pad);
    }

    const d = a.data || {};
    const data_note = d.mode === "live"
      ? `Returns are from AMFI NAVs as of ${root.XRayData ? root.XRayData.fmtDate(d.asOf) : d.asOf}${d.illustrativeFunds && d.illustrativeFunds.length ? `; ${d.illustrativeFunds.length} fund${d.illustrativeFunds.length > 1 ? "s use" : " uses"} illustrative figures` : ""}.`
      : "Figures are illustrative demo data, not live market data.";
    return { headline, summary, insights, actions, nj_message, data_note,
      partner_pitch: a.status === "nj_client"
        ? "Your partner already knows your plan. Book a quick review to keep it on track."
        : "Book a free 15-minute call. Your NJ partner will walk you through these findings and a fix plan." };
  }

  // ------------------------------------------------------------------------
  // "Top / best schemes" questions. Answered ONLY from the live AMFI ranking of
  // every Indian scheme (rankAnswer); never from the demo/sample schemes in
  // config.js, and no NJ scheme is added or tagged. Any AMC's scheme may be
  // named; buying is pointed to an NJ advisor (NJ is the platform).
  const CATS = ["Large Cap", "Mid Cap", "Small Cap", "Flexi Cap", "Value", "ELSS", "Thematic", "Index", "Balanced Advantage", "Arbitrage", "Corporate Bond", "Overnight", "Liquid"];
  // The calendar year (or financial year) a question asks about, mirrors
  // markettools.parse_year: "in year 2022" -> {year: 2022}; "FY 2022-23" and
  // "FY23" -> {year: 2022, fy: true}; "this year" -> the current year so far.
  function parseYear(q) {
    const s = String(q || "");
    const y2 = x => (+x < 100 ? +x + 2000 : +x);
    let m = /\b(?:fy|financial\s+year|fiscal(?:\s+year)?)\s*'?(\d{4}|\d{2})(?!\d)(?:\s*[-–/]\s*'?(\d{4}|\d{2})(?!\d))?/i.exec(s);
    if (m) return m[2] ? { year: y2(m[1]), fy: true } : { year: y2(m[1]) - 1, fy: true };
    m = /\b(20[0-4]\d)\s*[-–/]\s*(\d{2})\b(?!\s*(?:rs|rupees|₹|%))/i.exec(s);
    if (m && y2(m[2]) === +m[1] + 1) return { year: +m[1], fy: true };
    m = /(?<![₹\d.,])\b(?:cy\s*)?(20[0-4]\d)\b(?!\s*(?:rs\b|rupees|₹|\/-|k\b|%|\d))/i.exec(s);
    if (m && !/(₹|\brs\.?|inr)\s*$/i.test(s.slice(0, m.index))) return { year: +m[1], fy: false };
    if (/\b(this|current) (calendar )?year\b|\bytd\b|year to date|so far this year|इस साल|આ વર્ષે/i.test(s)) return { year: new Date().getFullYear(), fy: false };
    return null;
  }
  const RETURN_WORD = /\b(returns?|gave|given|provided|delivered|made|earned|grew|growth|gain(ed|s)?|performance|perform(ed|ing)?|cagr)\b|रिटर्न|રિટર્ન/i;
  function rankQuery(q, suggest) {
    const s = (q || "").toLowerCase();
    const cat = CATS.find(c => s.includes(c.toLowerCase()) || s.includes(c.toLowerCase().replace(" ", "")));
    const isRank = /\b(top|best|highest|leading|rank|ranking|performing|performers?|most|maximum|max|gainers?|losers?|outperform\w*|worst|lowest|least|poorest|bottom|sabse|sauthi|zyada|jyada|vadhu)\b|टॉप|सबसे|बेस्ट|ટોપ|સૌથી|શ્રેષ્ઠ/.test(s);
    const yr = parseYear(q);
    let isFund = /fund|scheme|\bmfs?\b|\betfs?\b|फंड|स्कीम|ફંડ|સ્કીમ/.test(s) || !!cat;
    // "top 10 which provided highest returns in 2022": no word "fund", but a
    // ranking by return with nothing else named is read as mutual funds.
    const loose = !isFund && isRank && (RETURN_WORD.test(s) || yr) && !NON_MF.test(s);
    if (loose) isFund = true;
    if (!(isFund && isRank) && !suggest) return null;
    const period = /\b(1|one)[ -]?(year|yr|y)\b|last year|past year|12[ -]?months?|1 साल|एक साल|पिछले साल|1 વર્ષ|એક વર્ષ|ગયા વર્ષ/.test(s) ? 1
      : /\b(5|five)[ -]?(years?|yrs?|y)\b|5 साल|पाँच साल|5 વર્ષ|પાંચ વર્ષ/.test(s) ? 5 : 3;
    const m = /(?:top|best|worst|bottom|टॉप|ટોપ)\s*(\d{1,2})\b|\b(\d{1,2})\s*(?:best|top|worst|mutual|funds?|schemes?|फंड|स्कीम|ફંડ|સ્કીમ)/.exec(s);
    const n = Math.min(10, Math.max(3, m ? +(m[1] || m[2]) : 5));
    const order = /\b(worst|lowest|least|poorest|bottom)\b/.test(s) ? "worst" : "best";
    return { n, period, cat, ...(yr ? { year: yr.year, fy: yr.fy } : {}), ...(order === "worst" ? { order } : {}), ...(loose ? { loose: true } : {}) };
  }
  // ------------------------------------------------------------------------
  // Market. Every answer defaults to INDIA ("top 10 MFs" = Indian schemes).
  // Only when the question names another country do we answer for that one.
  // Same rule in server.py (market_of) and agent.md section 13.
  const FOREIGN = [
    ["US", /\b(US|U\.S\.?|USA)\b|\b(united states|america|american|wall street|s&p ?500|nasdaq|dow jones)\b|अमेरिका|અમેરિકા/i, true],
    ["UK", /\b(UK|U\.K\.)\b|\b(united kingdom|britain|british|england|ftse)\b/i, true],
    ["Canada", /\bcanad(a|ian)\b/i], ["Australia", /\baustralia(n)?\b/i], ["Singapore", /\bsingapore\b/i],
    ["UAE", /\b(UAE|dubai|abu dhabi|emirates)\b/i], ["Japan", /\bjapan(ese)?\b/i], ["China", /\bchin(a|ese)\b/i],
    ["Germany", /\bgerman(y)?\b/i], ["Europe", /\beurope(an)?\b/i],
  ];
  function marketOf(q) {
    const s = String(q || "");
    if (/\bindia(n)?\b|भारत|ભારત/i.test(s)) return "India"; // "Indian funds that invest in the US" is still India
    for (const [name, rx] of FOREIGN) {
      // "US" only counts in capitals so "suggest us a fund" stays India.
      const m = rx.exec(s);
      if (m && !(name === "US" && /^us$/.test(m[0]))) return name;
    }
    return "India";
  }
  function foreignAnswer(market, q) {
    const rank = rankQuery(q) || /fund|scheme|etf|stock|invest/i.test(q);
    if (market === "US" && rank)
      return "You asked about the US, so this is about US funds, not Indian ones. WealthGenix's return data covers Indian mutual funds only, so I can't rank US funds by return here. "
        + "Widely held US funds are low-cost S&P 500 and total-market index funds from houses like Vanguard, Fidelity, Schwab and iShares (examples, not a ranking). "
        + "Check current US returns on Morningstar or the fund house's site. From India you can invest in US markets through Indian international funds and fund of funds, within SEBI's overseas limits. Contact an NJ advisor for free to see the options.";
    return `You asked about ${market}, so this answer is about ${market}, not India. WealthGenix's data covers Indian markets only, so I can't give exact ${market} figures or rankings here. `
      + `Check ${market}'s regulator or a fund-data site for current numbers. If you want to invest in ${market} from India, Indian international funds and fund of funds are the usual route, and an NJ partner can explain them.`;
  }

  // Follow-ups such as "in India", "all funds" or "for 5 years" re-use the
  // last ranking question with the new detail.
  const SUGGEST = /which fund|which scheme|suggest|recommend|good fund|कौन-सा फंड|कौन सी स्कीम|सुझा|કયું ફંડ|કઈ સ્કીમ|સૂચવ/i;
  const FOLLOW = /india|inida|indian|overall|whole|entire|all (the )?(funds|schemes|market)|market|actual|real|भारत|सभी|पूरे|ભારત|બધા|આખા/i;
  // Not mutual funds: bonds, FDs, stocks, IPOs, gold... These go to the
  // model (with live web results when search is on), never to the AMFI fund
  // ranking. "gold fund" / "bond funds" are still funds. Mirrors NOT_MF in websearch.py.
  const NON_MF = /\b(ipos?|stocks?|shares?|equities|bonds?|fds?|fixed[ -]?incomes?|fixed deposits?|term deposits?|deposits?|ncds?|debentures?|t-?bills?|treasury bills?|g-?secs?|government securities|gilts?|ppf|nsc|scss|kvp|post office|small savings|savings schemes?|sgbs?|sovereign gold|gold|silver|crypto|bitcoin|reits?|invits?|real estate|property|insurance|nps|annuit(y|ies))\b(?!\s+(mutual\s+)?(funds?|schemes?|etfs?)\b)|आईपीओ|शेयर|एफडी|बॉन्ड|આઈપીઓ|શેર|એફડી|બોન્ડ/i;
  const FUND_WORD = /\bfunds?\b|\bschemes?\b|\bmf\b|\betfs?\b|फंड|स्कीम|ફંડ|સ્કીમ/i;
  // Fund size (AUM) is not in the AMFI NAV data, so "largest funds by AUM" is
  // never answered with the return ranking: it goes to the model (live web
  // results when search is on) or gets an honest "no live AUM data" answer.
  // Mirrors AUM in websearch.py.
  const AUM = /\b(aum|aaum|assets? under management|fund size|corpus size|size of (the )?(fund|scheme)s?|(largest|biggest) (\w+ ){0,3}(mutual )?(funds?|schemes?|amcs?|fund houses?)|(funds?|schemes?|amcs?) (with|by) (the )?(largest|biggest|highest|most) (aum|assets|size|corpus))\b|एयूएम|સૌથી મોટા|सबसे बड़े/i;
  const isAum = q => AUM.test(String(q || ""));
  function rankIntent(messages) {
    const users = (messages || []).filter(m => m.role === "user").map(m => m.content || "");
    const q = users[users.length - 1] || "";
    if (marketOf(q) !== "India") return null; // another country: not the Indian ranking
    if (isAum(q)) return null; // fund size, not returns
    if (NON_MF.test(q) && !FUND_WORD.test(q.replace(NON_MF, ""))) return null; // "top 10 fixed incomes", "suggest some FDs"
    if (/\b(replace|switch|sell|exit|redeem)\b/i.test(q) && !rankQuery(q)) return null; // about their own funds
    const own = rankQuery(q) || (SUGGEST.test(q) && rankQuery(q, true));
    if (own) return own;
    const prev = users.slice(0, -1).reverse().map(x => rankQuery(x) || (SUGGEST.test(x) && rankQuery(x, true))).find(Boolean);
    if (!prev || q.split(/\s+/).length > 8) return null;
    const mod = rankQuery(q, true);
    const s = q.toLowerCase();
    const yr = parseYear(q);
    const hasPeriod = /\b(1|one|3|three|5|five)[ -]?(years?|yrs?|y)\b|last year|साल|વર્ષ/.test(s) && !yr, hasN = /\b(top|best)?\s*\d{1,2}\b/.test(s.replace(/\b20\d\d\b/g, "")) && !hasPeriod;
    if (!FOLLOW.test(q) && !mod.cat && !hasPeriod && !hasN && !yr) return null;
    const out = { n: hasN ? mod.n : prev.n, period: hasPeriod ? mod.period : prev.period, cat: mod.cat || prev.cat };
    if (yr) Object.assign(out, yr); // "and 2021?"
    else if (!hasPeriod && prev.year) Object.assign(out, { year: prev.year, fy: prev.fy }); // "only small cap" keeps the year
    if (prev.order) out.order = prev.order;
    return out;
  }

  // Live ranking of every Indian scheme (server: /api/funds/top, AMFI data).
  async function liveRank(rq) {
    if (FORCE_OFFLINE) return null;
    try {
      const u = `api/funds/top?period=${rq.period}&n=${rq.n}${rq.cat ? "&category=" + encodeURIComponent(rq.cat) : ""}`
        + (rq.year ? `&year=${rq.year}${rq.fy ? "&fy=1" : ""}` : "") + (rq.order === "worst" ? "&order=worst" : "");
      const r = await fetch(u);
      if (!r.ok) return null;
      const j = await r.json();
      if (j.state === "ready") return { ...j, cat: rq.cat, src: "market", loose: rq.loose };
      if (j.state === "building") return { warming: true, done: j.done || 0, total: j.total || 0 };
    } catch (_) { /* server without market data */ }
    return null;
  }
  const RANK_TXT = {
    en: {
      head: (k, c, p, t, d) => `Top ${k} ${c ? c + " " : ""}mutual funds in India by ${p}-year return (Direct Plan, Growth; ranked from ${t} schemes, AMFI NAVs as of ${d}):`,
      cols: p => ["#", "Scheme", "Category", `${p}Y return`],
      headY: (k, c, w, t, d, worst) => `${worst ? "Bottom" : "Top"} ${k} ${c ? c + " " : ""}mutual funds in India by return in ${w} (Direct Plan, Growth; ranked from ${t} schemes open today, AMFI NAVs as of ${d}):`,
      when: (L, f, t) => L.partial ? `${L.year} so far, ${f} to ${t}` : `${L.name}, ${f} to ${t}`,
      colsY: y => ["#", "Scheme", "Category", `${y} return`],
      worst: (k, c, p, t, d) => `Bottom ${k} ${c ? c + " " : ""}mutual funds in India by ${p}-year return (Direct Plan, Growth; from ${t} schemes, AMFI NAVs as of ${d}):`,
      loose: "You didn't say which investment, so I've read this as mutual funds in India. For stocks or IPOs, ask \"top 10 stocks in 2022\".",
      yearNone: (why, y, ys) => (why === "future" ? `${y} hasn't happened yet, so there are no returns for it.`
        : why === "before-direct" ? `I can't rank ${y}: Direct plans only began on 1 January 2013, so year-by-year returns start in 2013.`
        : `I can't work out returns for ${y} from the AMFI data I have, and I won't guess.`)
        + (ys && ys.length ? ` I have years ${ys[0]} to ${ys[1]}.` : "") + " I can rank every Indian scheme by 1, 3 or 5-year return instead: ask \"top 10 funds by 3-year return\".",
      aum: "I don't have live **AUM (fund size)** data, so I can't rank schemes by size without guessing. AUM changes every month.\n\nWhere to check the latest AUM:\n- AMFI's monthly AUM data on amfiindia.com\n- Each scheme's latest factsheet on its fund house's website\n\nI can rank every Indian scheme by return instead: ask \"top 10 funds by 3-year return\". A bigger fund isn't always a better one: contact an NJ advisor for free to compare any scheme's size, cost and returns.",
      tail: "Past returns do not guarantee future returns. Contact an NJ advisor for free to invest in any of these and check which ones fit your goal and risk.",
      warm: (x, t) => `I'm loading today's returns for every mutual fund in India from AMFI${t ? ` (${x} of ${t} schemes so far)` : ""}. Ask again in a minute for the full ranking. An NJ advisor can help you invest in any scheme.`,
      none: c => `I couldn't find ${c ? c + " " : ""}schemes with enough history for that period. Try another period, or contact an NJ advisor for free.`,
      unavailable: "I can't rank funds right now: **live market data** (AMFI NAVs for every mutual fund in India) **isn't available**, and I won't guess or pass off demo funds as the market.\n\n- Please try again in a few minutes.\n- Meanwhile, an NJ advisor can compare any scheme's returns and costs with you and help you choose.",
    },
    hi: {
      head: (k, c, p, t, d) => `${p} साल के रिटर्न के हिसाब से भारत के टॉप ${k} ${c ? c + " " : ""}म्यूचुअल फंड (डायरेक्ट प्लान, ग्रोथ; ${t} स्कीमों में से, AMFI NAV ${d} तक):`,
      cols: p => ["#", "स्कीम", "कैटेगरी", `${p} साल रिटर्न`],
      headY: (k, c, w, t, d, worst) => `${w} में रिटर्न के हिसाब से भारत के ${worst ? "सबसे कमज़ोर" : "टॉप"} ${k} ${c ? c + " " : ""}म्यूचुअल फंड (डायरेक्ट प्लान, ग्रोथ; आज खुली ${t} स्कीमों में से, AMFI NAV ${d} तक):`,
      when: (L, f, t) => L.fy ? `${L.name} (${f} से ${t})` : L.partial ? `${L.year} में अब तक (${f} से ${t})` : `साल ${L.year} (${f} से ${t})`,
      colsY: y => ["#", "स्कीम", "कैटेगरी", `${y} रिटर्न`],
      worst: (k, c, p, t, d) => `${p} साल के रिटर्न के हिसाब से भारत के सबसे कमज़ोर ${k} ${c ? c + " " : ""}म्यूचुअल फंड (डायरेक्ट प्लान, ग्रोथ; ${t} स्कीमों में से, AMFI NAV ${d} तक):`,
      loose: "आपने निवेश का प्रकार नहीं बताया, इसलिए मैंने इसे भारत के म्यूचुअल फंड माना है। शेयर या IPO के लिए पूछें \"2022 के टॉप 10 शेयर\"।",
      yearNone: (why, y, ys) => (why === "future" ? `${y} अभी आया नहीं है, इसलिए उसका रिटर्न नहीं है।`
        : why === "before-direct" ? `मैं ${y} की रैंकिंग नहीं दे सकता: डायरेक्ट प्लान 1 जनवरी 2013 से शुरू हुए, इसलिए साल-दर-साल रिटर्न 2013 से हैं।`
        : `मेरे पास मौजूद AMFI डेटा से ${y} का रिटर्न नहीं निकल रहा, और मैं अंदाज़ा नहीं लगाऊँगा।`)
        + (ys && ys.length ? ` मेरे पास ${ys[0]} से ${ys[1]} तक के साल हैं।` : "") + " इसकी जगह मैं 1, 3 या 5 साल के रिटर्न से रैंकिंग दे सकता हूँ: पूछें \"3 साल के रिटर्न के हिसाब से टॉप 10 फंड\"।",
      aum: "मेरे पास लाइव **AUM (फंड का आकार)** डेटा नहीं है, इसलिए मैं अंदाज़ा लगाए बिना स्कीमों को आकार के हिसाब से रैंक नहीं कर सकता। AUM हर महीने बदलता है।\n\nताज़ा AUM यहाँ देखें:\n- amfiindia.com पर AMFI का मासिक AUM डेटा\n- फंड हाउस की वेबसाइट पर हर स्कीम की ताज़ा फ़ैक्टशीट\n\nइसकी जगह मैं भारत की हर स्कीम को रिटर्न के हिसाब से रैंक कर सकता हूँ: पूछें \"3 साल के रिटर्न के हिसाब से टॉप 10 फंड\"। बड़ा फंड हमेशा बेहतर नहीं होता: किसी भी स्कीम का आकार, खर्च और रिटर्न मिलाने के लिए मुफ़्त में NJ सलाहकार से संपर्क करें।",
      tail: "पिछला रिटर्न भविष्य की गारंटी नहीं है। इनमें से किसी में निवेश के लिए मुफ़्त में NJ सलाहकार से संपर्क करें, वे बताएँगे कि आपके लक्ष्य और जोखिम के लिए कौन-सी सही है।",
      warm: (x, t) => `मैं AMFI से भारत के हर म्यूचुअल फंड का आज का रिटर्न लोड कर रहा हूँ${t ? ` (अब तक ${t} में से ${x} स्कीम)` : ""}। पूरी रैंकिंग के लिए एक मिनट बाद फिर पूछें। किसी भी स्कीम में निवेश के लिए NJ सलाहकार मदद कर सकते हैं।`,
      none: c => `उस अवधि के लिए पर्याप्त इतिहास वाली ${c ? c + " " : ""}स्कीमें नहीं मिलीं। दूसरी अवधि आज़माएँ या NJ पार्टनर से पूछें।`,
      unavailable: "अभी मैं फंड की रैंकिंग नहीं दे सकता: **लाइव बाज़ार डेटा** (भारत के हर म्यूचुअल फंड का AMFI NAV) **उपलब्ध नहीं है**, और मैं अंदाज़ा नहीं लगाऊँगा या डेमो फंड को बाज़ार की तरह नहीं दिखाऊँगा।\n\n- कुछ मिनट बाद फिर पूछें।\n- तब तक NJ सलाहकार आपके साथ किसी भी स्कीम का रिटर्न और खर्च देखकर चुनने में मदद कर सकते हैं।",
    },
    gu: {
      head: (k, c, p, t, d) => `${p} વર્ષના રિટર્ન મુજબ ભારતના ટોપ ${k} ${c ? c + " " : ""}મ્યુચ્યુઅલ ફંડ (ડાયરેક્ટ પ્લાન, ગ્રોથ; ${t} સ્કીમમાંથી, AMFI NAV ${d} સુધી):`,
      cols: p => ["#", "સ્કીમ", "કેટેગરી", `${p} વર્ષ રિટર્ન`],
      headY: (k, c, w, t, d, worst) => `${w}માં રિટર્ન પ્રમાણે ભારતના ${worst ? "સૌથી નબળા" : "ટોપ"} ${k} ${c ? c + " " : ""}મ્યુચ્યુઅલ ફંડ (ડાયરેક્ટ પ્લાન, ગ્રોથ; આજે ખુલ્લી ${t} સ્કીમમાંથી, AMFI NAV ${d} સુધી):`,
      when: (L, f, t) => L.fy ? `${L.name} (${f} થી ${t})` : L.partial ? `${L.year}માં અત્યાર સુધી (${f} થી ${t})` : `વર્ષ ${L.year} (${f} થી ${t})`,
      colsY: y => ["#", "સ્કીમ", "કેટેગરી", `${y} રિટર્ન`],
      worst: (k, c, p, t, d) => `${p} વર્ષના રિટર્ન પ્રમાણે ભારતના સૌથી નબળા ${k} ${c ? c + " " : ""}મ્યુચ્યુઅલ ફંડ (ડાયરેક્ટ પ્લાન, ગ્રોથ; ${t} સ્કીમમાંથી, AMFI NAV ${d} સુધી):`,
      loose: "તમે રોકાણનો પ્રકાર કહ્યો નથી, એટલે મેં તેને ભારતના મ્યુચ્યુઅલ ફંડ ગણ્યા છે. શેર કે IPO માટે પૂછો \"2022ના ટોપ 10 શેર\".",
      yearNone: (why, y, ys) => (why === "future" ? `${y} હજી આવ્યું નથી, એટલે તેનું રિટર્ન નથી.`
        : why === "before-direct" ? `હું ${y}ની રેન્કિંગ આપી શકતો નથી: ડાયરેક્ટ પ્લાન 1 જાન્યુઆરી 2013થી શરૂ થયા, એટલે વર્ષવાર રિટર્ન 2013થી છે.`
        : `મારી પાસેના AMFI ડેટામાંથી ${y}નું રિટર્ન નીકળતું નથી, અને હું અનુમાન નહીં કરું.`)
        + (ys && ys.length ? ` મારી પાસે ${ys[0]} થી ${ys[1]} સુધીનાં વર્ષ છે.` : "") + " તેના બદલે હું 1, 3 કે 5 વર્ષના રિટર્નથી રેન્કિંગ આપી શકું: પૂછો \"3 વર્ષના રિટર્ન પ્રમાણે ટોપ 10 ફંડ\".",
      aum: "મારી પાસે લાઇવ **AUM (ફંડનું કદ)** ડેટા નથી, એટલે હું અનુમાન વિના સ્કીમોને કદ પ્રમાણે રેન્ક કરી શકતો નથી. AUM દર મહિને બદલાય છે.\n\nતાજું AUM અહીં જુઓ:\n- amfiindia.com પર AMFIનો માસિક AUM ડેટા\n- ફંડ હાઉસની વેબસાઇટ પર દરેક સ્કીમની તાજી ફેક્ટશીટ\n\nતેના બદલે હું ભારતની દરેક સ્કીમને રિટર્ન પ્રમાણે રેન્ક કરી શકું: પૂછો \"3 વર્ષના રિટર્ન પ્રમાણે ટોપ 10 ફંડ\". મોટું ફંડ હંમેશાં વધુ સારું નથી હોતું: કોઈ પણ સ્કીમનું કદ, ખર્ચ અને રિટર્ન સરખાવવા મફતમાં NJ સલાહકારનો સંપર્ક કરો.",
      tail: "ભૂતકાળનું રિટર્ન ભવિષ્યની ગેરંટી નથી. આમાંથી કોઈમાં રોકાણ માટે મફતમાં NJ સલાહકારનો સંપર્ક કરો, તેઓ કહેશે કે તમારા લક્ષ્ય અને જોખમ માટે કઈ યોગ્ય છે.",
      warm: (x, t) => `હું AMFI પરથી ભારતના દરેક મ્યુચ્યુઅલ ફંડનું આજનું રિટર્ન લોડ કરી રહ્યો છું${t ? ` (અત્યાર સુધી ${t}માંથી ${x} સ્કીમ)` : ""}. આખી રેન્કિંગ માટે એક મિનિટ પછી ફરી પૂછો. કોઈ પણ સ્કીમમાં રોકાણ માટે NJ સલાહકાર મદદ કરી શકે છે.`,
      none: c => `એ સમયગાળા માટે પૂરતા ઇતિહાસવાળી ${c ? c + " " : ""}સ્કીમ મળી નથી. બીજો સમયગાળો અજમાવો કે NJ પાર્ટનરને પૂછો.`,
      unavailable: "હમણાં હું ફંડની રેન્કિંગ આપી શકતો નથી: **લાઇવ બજાર ડેટા** (ભારતના દરેક મ્યુચ્યુઅલ ફંડની AMFI NAV) **ઉપલબ્ધ નથી**, અને હું અનુમાન નહીં કરું કે ડેમો ફંડને બજાર તરીકે નહીં બતાવું.\n\n- થોડી મિનિટ પછી ફરી પૂછો.\n- ત્યાં સુધી NJ સલાહકાર તમારી સાથે કોઈ પણ સ્કીમનું રિટર્ન અને ખર્ચ જોઈને પસંદ કરવામાં મદદ કરી શકે છે.",
    },
  };
  const rankUnavailable = (lang = "en") => (RANK_TXT[lang] || RANK_TXT.en).unavailable;
  const aumUnavailable = (lang = "en") => (RANK_TXT[lang] || RANK_TXT.en).aum;
  const cell = x => String(x == null ? "" : x).replace(/\|/g, "/");
  async function rankAnswer(rq, lang = "en") {
    const T = RANK_TXT[lang] || RANK_TXT.en;
    const r = await liveRank(rq);
    if (r && r.warming) return T.warm(r.done, r.total);
    if (r && r.list) {
      const lead = rq.loose ? T.loose + "\n\n" : "";
      if (r.year && r.reason) return lead + T.yearNone(r.reason, r.year, r.years);
      if (!r.list.length) return lead + T.none(rq.cat);
      const fd = x => (root.XRayData && x ? root.XRayData.fmtDate(x) : x);
      const d = fd(r.asOf), worst = r.order === "worst";
      let head, cols;
      if (r.year) {
        const L = { ...(r.label || {}), year: r.year, fy: r.fy };
        head = T.headY(r.list.length, rq.cat || "", T.when(L, fd(L.from), fd(L.to)), r.total, d, worst);
        cols = T.colsY(r.fy ? (L.name || "FY") : r.year);
      } else {
        head = (worst ? T.worst : T.head)(r.list.length, rq.cat || "", r.period, r.total, d);
        cols = T.cols(r.period);
      }
      // A table (scheme, category, return); js/md.js shows it, the text still reads well as is.
      return lead + head + "\n\n"
        + "| " + cols.join(" | ") + " |\n|" + cols.map(() => "---").join("|") + "|\n"
        + r.list.map((f, i) => `| ${i + 1} | ${cell(f.name)} | ${cell(f.category)} | ${f.ret}% |`).join("\n") + "\n\n" + T.tail;
    }
    // No market data (opened as a file, demo mode, or the server can't reach AMFI): say so honestly.
    return T.unavailable;
  }

  function offlineChat(a, q) {
    if (isAum(q)) return aumUnavailable("en");
    if (rankQuery(q)) return (RANK_TXT.en).unavailable;
    q = (q || "").toLowerCase();
    const c = Object.fromEntries(a.checks.map(x => [x.key, x]));
    const named = a.holdings.find(h => { const k = String(h.name || "").toLowerCase().split(/\s+/).slice(0, 2).join(" "); return k.length >= 5 && q.includes(k); });
    if (named && !/\b(fd|fds|deposit|bond)\b/.test(q)) {
      const pf = ((c.performance && c.performance.data && c.performance.data.funds) || []).find(x => x.fund === named.name);
      const share = Math.round(named.value / a.totals.value * 100);
      const perf = pf ? ` Over 3 years it returned ${pf.cagr3}% a year against ${pf.benchmarkCagr3}% for the ${pf.benchmark}, ${pf.verdict === "trailing" ? "so it is trailing its benchmark" : pf.verdict === "beating" ? "ahead of its benchmark" : "roughly in line"}.` : "";
      const sw = a.njSuggestions.find(x => x.replace === named.name);
      return `${named.name} is ₹${fmt(named.value)}, ${share}% of your portfolio.${perf}` + (sw ? ` The scan suggests looking at ${sw.withName} instead (${sw.uplift || sw.reason}).` : "")
        + " This is an insight, not advice: an NJ partner can help you decide whether to keep, switch or sell it.";
    }
    if (/\b(buy|purchase|order|invest for me)\b/.test(q)) return "I can't place orders. Contact an NJ advisor for free: they can buy or switch any scheme with you after a free call.";
    if (/partner|\bcall\b|book|talk to|advisor|adviser/.test(q)) return `Yes. Tap "Fix this with an NJ partner" to book a free call. Your partner gets this scan (score ${a.score}/100) and its top actions before the call, so you don't have to explain everything again.`;
    if (/\bgold\b/.test(q)) { const g = a.mix.find(m => m.kind === "gold"); return g ? `Gold is ₹${fmt(g.value)}, ${g.share}% of your portfolio. Many planners keep gold at 5 to 10% as a hedge; Sovereign Gold Bonds or gold funds avoid making charges and storage worries.` : "Your scan has no gold. Some investors keep 5 to 10% in gold as a hedge, through gold funds or Sovereign Gold Bonds."; }
    if (/overlap|same stock|duplicate/.test(q)) return c.overlap.fact + " Holding one fund per style gives you the same exposure with fewer fees. An NJ partner can suggest which one to keep.";
    if (/cost|fee|expense|ter|charge/.test(q)) return c.cost.fact + " Lower-cost schemes exist in most categories, and the scan's switch ideas show them where live data is available.";
    if (/nifty|benchmark|return|perform|lag/.test(q)) return c.performance.fact + " Ask me for the top funds in a category (for example \"top mid cap funds by 3-year return\") to compare with the whole market (past performance is not a guarantee of future returns).";
    if (/equity|allocation|asset mix|risk/.test(q) && !/\b(fds?|bonds?|deposit)\b/.test(q)) return c.allocation.fact;
    if (/goal|target|sip|enough/.test(q)) return c.goal.fact;
    if (/save tax|tax|80c|elss|harvest|capital gain/.test(q) && c.tax) return c.tax.fact + " Your NJ partner can time the sales before 31 March.";
    if (/\bfds?\b|deposit|bond|fixed|interest|rating/.test(q)) return c.fixedIncome ? c.fixedIncome.fact + " An NJ advisor can help you buy AAA-rated bonds and corporate FDs that mature before your goal." : "You have no FDs or bonds in this scan. Add them in the form to check their real return and safety.";
    if (/ipo|share|stock|equity/.test(q) && c.concentration) return c.concentration.fact + " An NJ advisor can help you apply to IPOs and hold diversified funds from any fund house.";
    if (/risk|equity|debt|allocation|safe/.test(q)) return c.allocation.fact;
    if (/which fund|which scheme|suggest|recommend|where (should|to) (i )?invest|good fund/.test(q)) return (RANK_TXT.en).unavailable;
    if (/nj|switch|invest|app/.test(q)) {
      const sw = a.njSuggestions.filter(s => s.with).slice(0, 3);
      return (sw.length ? `Based on your scan and live AMFI data, options worth comparing are ${sw.map(s => `${s.withName} instead of ${s.replace}`).join("; ")}. ` : "")
        + "Contact an NJ advisor for free to invest in any scheme, from any fund house, and confirm what suits you.";
    }
    if (/score|health|why (is|was) my|what('?s| is) wrong|explain my|my report|what should i do|do first|change anything|diversif/.test(q)) {
      const worst = a.checks.filter(x => x.severity === "high" || x.severity === "medium").sort((x, y) => y.penalty - x.penalty).slice(0, 2);
      return `Your Wealth Health Score is ${a.score}/100 (${a.grade}).` + (worst.length ? ` The biggest drags: ${worst.map(x => x.fact).join(" ")}` : " Nothing major is wrong.")
        + (a.actions[0] ? ` First step: ${a.actions[0].title}.` : "") + " An NJ partner can help you act on it.";
    }
    return `Your score is ${a.score}/100. The top fix is: ${a.actions[0] ? a.actions[0].title : "keep doing what you are doing"}. Ask me about costs, overlap, returns vs Nifty 50, allocation or your goal.`;
  }

  root.XRayAI = { health, ensureLive, logLocal, explain, chat, chatStream, timedFetch, LIMIT, generalTopic, questionScope, isPersonal, offline, docHelp, docHelpOffline, rankQuery, rankIntent, rankAnswer, rankUnavailable, aumUnavailable, isAum, marketOf, foreignAnswer, get status() { return status; }, FORCE_OFFLINE };
})(window);
