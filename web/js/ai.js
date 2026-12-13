/* ==========================================================================
   NJ WealthGenix — AI layer (browser side)
   Calls the local server, which forwards to the hosted Qwen model with the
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

  async function health() {
    if (FORCE_OFFLINE) { status = { live: false, model: null, checked: true }; return status; }
    try {
      const r = await timedFetch("api/health", { cache: "no-store" }, LIMIT.health);
      const j = await r.json();
      status = { live: !!j.ai, model: j.model || null, checked: true };
    } catch (e) { status = { live: false, model: null, checked: true }; }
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
  // general knowledge plus the investor's X-Ray. Same rules as
  // question_scope() in server.py and AiService.questionScope() in the backend.
  const PERSONAL = new RegExp([
    "\\b(my|mine|our|ours|myself)\\b",
    "\\b(should|shall|must|would) i (buy|sell|keep|hold|invest|switch|redeem|stop|continue|add|exit|move|increase|reduce|start|put|change|worry|do)\\b", "\\bdo i need\\b",
    "\\bam i\\b", "\\bdo i (have|hold|own)\\b", "\\bdid i\\b", "\\bcan i afford\\b",
    "\\bi (have|hold|own|invested|bought)\\b", "\\bi'?ve (invested|bought|got)\\b", "\\bi'?m (invested|holding)\\b",
    "\\b(for|suit|suits|suitable for|right for|good for) me\\b",
    "\\bx-?ray\\b", "\\bscore\\b", "\\breport\\b", "\\b(this|the) portfolio\\b", "\\bholdings?\\b",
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
  // portfolio numbers, even after an X-Ray.
  function offlineAnswer(analysis, messages, lang) {
    const q = messages[messages.length - 1].content;
    const mkt = marketOf(q);
    if (mkt !== "India") return foreignAnswer(mkt, q);
    if (!analysis || questionScope(messages, analysis) === "general") return generalChat(q, lang);
    return lang !== "en" && root.I18N ? root.I18N.chat(analysis, q, lang) : offlineChat(analysis, q);
  }

  async function chat(analysis, messages, lang = "en") {
    const rq = rankIntent(messages);
    if (rq) return rankAnswer(rq, lang);
    if (status.live) {
      try {
        const r = await timedFetch("api/chat", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ analysis, messages, lang }),
        }, LIMIT.chatFirst);
        if (r.ok) { const j = await r.json(); if (j.reply) return j.reply; }
      } catch (e) { console.warn("[X-Ray] live chat failed", e); }
    }
    return offlineAnswer(analysis, messages, lang);
  }


  // Streaming chat for the Ask WealthGenix sheet. analysis may be null (no
  // X-Ray run yet): the model then answers general questions. onToken gets
  // each piece of text as it arrives. Throws when the live model cannot be
  // reached or goes quiet for too long (error.timeout), so the chat can show
  // its error state with Retry. Aborting opts.signal (the Stop button) ends
  // the stream at once with an AbortError, and the server cancels the model
  // call. In demo mode the offline writer's answer is streamed out locally.
  async function chatStream(analysis, messages, lang = "en", onToken = () => {}, opts = {}) {
    const outer = opts.signal;
    if (outer && outer.aborted) throw abortError();
    // "Top funds" questions are answered from live AMFI data for the whole
    // Indian market, in every mode, so the numbers are real and exact.
    const rq = rankIntent(messages);
    if (rq) { const text = await rankAnswer(rq, lang); await localStream(text, onToken, opts); return text; }
    if (status.live) {
      if (navigator.onLine === false) { const e = new Error("offline"); e.offline = true; throw e; }
      // Watchdog: the model must start answering within chatFirst, then never
      // go silent for longer than chatIdle. (A Qwen "thinking" phase is hidden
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
    const text = offlineAnswer(analysis, messages, lang);
    await localStream(text, onToken, opts);
    if (outer && outer.aborted) throw abortError();
    return text;
  }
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

  // Answers before any X-Ray has run (demo mode). Templates live in i18n.js
  // under gen.* so Hindi and Gujarati work too.
  function generalChat(q, lang) {
    const L = root.I18N, f = k => (L ? L.f(k) : k);
    const rq = rankQuery(q) || (/which fund|which scheme|suggest|recommend|good fund|कौन-सा फंड|कौन सी स्कीम|सुझा|કયું ફંડ|કઈ સ્કીમ|સૂચવ/i.test(q) && rankQuery(q, true));
    if (rq) return lang !== "en" && L && L.rank ? L.rank(rq, lang) : rankReply(rankFunds(rq));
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
    if (/review|my portfolio|my fund|my score|health|x-?ray|पोर्टफोलियो|मेरे फंड|પોર્ટફોલિયો|મારા ફંડ/.test(s)) return "review";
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
      nj_message = `Consolidating with NJ could put more of your money in schemes like ${a.topNJ[0].name} (${a.topNJ[0].cagr3}% 3-year return).`;
    } else {
      headline = `${first}, your portfolio scores ${a.score}/100, and we found ${Math.min(3, a.actions.length)} money leaks.`;
      summary = `You hold ${a.totals.funds} ${a.mix && a.mix.length > 1 ? "investments" : "funds"} worth ₹${fmt(a.totals.value)}. ${trailing.length ? `${trailing.length} ${trailing.length === 1 ? "trails" : "trail"} the ${trailing[0].benchmark}, ` : ""}${c.overlap.data.pairs.length ? "several own the same stocks, " : ""}${c.fixedIncome && c.fixedIncome.severity !== "good" ? "some FDs or bonds earn less than inflation after tax or carry credit risk, " : ""}${c.concentration && c.concentration.severity !== "good" ? "a few stock or IPO bets carry too much weight, " : ""}and you pay about ₹${fmt(c.cost.data.extraPerYear)} a year more than you need to.`;
      nj_message = `An NJ partner can fix this in one conversation, and schemes like ${a.topNJ[0].name} have delivered ${a.topNJ[0].cagr3}% a year over 3 years.`;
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
        if (d.switchRows.length) bits.push(d.switchTax ? `moving to NJ schemes costs about ₹${fmt(d.switchTax)} in tax, which the higher return earns back in about ${d.paybackMonths} month${d.paybackMonths > 1 ? "s" : ""}` : `moving to NJ schemes costs no tax this year`);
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
        { title: "Add a tax-saving NJ ELSS SIP", why: "Save tax under the old regime while staying invested in equity." },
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
  // "Top / best schemes" questions. Any AMC's scheme may be named; buying is
  // always pointed to the NJ E-Wealth app.
  const CATS = ["Large Cap", "Mid Cap", "Small Cap", "Flexi Cap", "Value", "ELSS", "Thematic", "Index", "Balanced Advantage", "Arbitrage", "Corporate Bond", "Overnight", "Liquid"];
  function rankQuery(q, suggest) {
    const s = (q || "").toLowerCase();
    const isFund = /fund|scheme|\bmf\b|फंड|स्कीम|ફંડ|સ્કીમ/.test(s);
    const isRank = /\b(top|best|highest|leading|rank|ranking|performing)\b|टॉप|सबसे|बेस्ट|ટોપ|સૌથી|શ્રેષ્ઠ/.test(s);
    if (!(isFund && isRank) && !suggest) return null;
    const period = /\b(1|one)[ -]?(year|yr|y)\b|last year|past year|12[ -]?months?|1 साल|एक साल|पिछले साल|1 વર્ષ|એક વર્ષ|ગયા વર્ષ/.test(s) ? 1
      : /\b(5|five)[ -]?(years?|yrs?|y)\b|5 साल|पाँच साल|5 વર્ષ|પાંચ વર્ષ/.test(s) ? 5 : 3;
    const m = /(?:top|best|टॉप|ટોપ)\s*(\d{1,2})\b|\b(\d{1,2})\s*(?:best|top|mutual|funds?|schemes?|फंड|स्कीम|ફંડ|સ્કીમ)/.exec(s);
    const n = Math.min(10, Math.max(3, m ? +(m[1] || m[2]) : 5));
    const cat = CATS.find(c => s.includes(c.toLowerCase()) || s.includes(c.toLowerCase().replace(" ", "")));
    return { n, period, cat };
  }
  function rankFunds({ n, period, cat }) {
    const CFG = root.XRAY_CONFIG, key = "cagr" + period;
    const pool = CFG.funds.filter(f => !f.fromCas && typeof f[key] === "number" && (!cat || f.category === cat));
    const list = pool.slice().sort((a, b) => b[key] - a[key]).slice(0, n)
      .map(f => ({ name: f.name, category: f.category, nj: !!f.nj, ret: f[key],
        real: !!(f.isLive || (period === 1 ? f.cagr1Live : f.illustrativeCagr3 != null)) }));
    const real = list.filter(f => f.real).length;
    const src = !real ? "illus" : real === list.length ? "live" : "mixed";
    return { list, total: pool.length, period, cat, src, live: src !== "illus", asOf: src !== "illus" ? CFG.dataStatus.asOf : null };
  }
  const rankLines = r => r.list.map((f, i) => `${i + 1}. ${f.name}${f.nj ? " (NJ)" : ""}: ${f.ret}%`).join("\n");
  function rankReply(r) {
    if (!r.list.length) return `WealthGenix has no ${r.cat || ""} schemes with ${r.period}-year returns to compare yet. An NJ partner can share the full list, and you can buy any scheme in the NJ E-Wealth app.`;
    const d = r.asOf && root.XRayData ? root.XRayData.fmtDate(r.asOf) : r.asOf;
    const src = r.src === "live" ? `AMFI NAVs as of ${d}` : r.src === "mixed" ? `AMFI NAVs as of ${d} where available, illustrative for the rest` : "illustrative demo data";
    const head = r.list.length === 1
      ? `The top ${r.cat ? r.cat + " " : ""}scheme by ${r.period}-year return WealthGenix tracks (${src}):`
      : `Top ${r.list.length} ${r.cat ? r.cat + " " : ""}mutual fund schemes by ${r.period}-year return, from the ${r.total} schemes WealthGenix tracks (${src}):`;
    return `${head}\n${rankLines(r)}\n`
      + "Past returns do not guarantee future returns. To buy any of these, use the NJ E-Wealth app, and an NJ partner can check which ones fit your goal and risk.";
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
        + "Check current US returns on Morningstar or the fund house's site. From India you can invest in US markets through Indian international funds and fund of funds, within SEBI's overseas limits. An NJ partner can show you the options in NJ E-Wealth.";
    return `You asked about ${market}, so this answer is about ${market}, not India. WealthGenix's data covers Indian markets only, so I can't give exact ${market} figures or rankings here. `
      + `Check ${market}'s regulator or a fund-data site for current numbers. If you want to invest in ${market} from India, Indian international funds and fund of funds are the usual route, and an NJ partner can explain them.`;
  }

  // Follow-ups such as "in India", "all funds" or "for 5 years" re-use the
  // last ranking question with the new detail.
  const SUGGEST = /which fund|which scheme|suggest|recommend|good fund|कौन-सा फंड|कौन सी स्कीम|सुझा|કયું ફંડ|કઈ સ્કીમ|સૂચવ/i;
  const FOLLOW = /india|inida|indian|overall|whole|entire|all (the )?(funds|schemes|market)|market|actual|real|भारत|सभी|पूरे|ભારત|બધા|આખા/i;
  function rankIntent(messages) {
    const users = (messages || []).filter(m => m.role === "user").map(m => m.content || "");
    const q = users[users.length - 1] || "";
    if (marketOf(q) !== "India") return null; // another country: not the Indian ranking
    if (/\b(replace|switch|sell|exit|redeem)\b/i.test(q) && !rankQuery(q)) return null; // about their own funds
    const own = rankQuery(q) || (SUGGEST.test(q) && rankQuery(q, true));
    if (own) return own;
    const prev = users.slice(0, -1).reverse().map(x => rankQuery(x) || (SUGGEST.test(x) && rankQuery(x, true))).find(Boolean);
    if (!prev || q.split(/\s+/).length > 8) return null;
    const mod = rankQuery(q, true);
    const s = q.toLowerCase();
    const hasPeriod = /\b(1|one|3|three|5|five)[ -]?(years?|yrs?|y)\b|last year|साल|વર્ષ/.test(s), hasN = /\b(top|best)?\s*\d{1,2}\b/.test(s) && !hasPeriod;
    if (!FOLLOW.test(q) && !mod.cat && !hasPeriod && !hasN) return null;
    return { n: hasN ? mod.n : prev.n, period: hasPeriod ? mod.period : prev.period, cat: mod.cat || prev.cat };
  }

  // Live ranking of every Indian scheme (server: /api/funds/top, AMFI data).
  async function liveRank(rq) {
    if (FORCE_OFFLINE) return null;
    try {
      const u = `api/funds/top?period=${rq.period}&n=${rq.n}${rq.cat ? "&category=" + encodeURIComponent(rq.cat) : ""}`;
      const r = await fetch(u);
      if (!r.ok) return null;
      const j = await r.json();
      if (j.state === "ready") return { ...j, cat: rq.cat, src: "market" };
      if (j.state === "building") return { warming: true, done: j.done || 0, total: j.total || 0 };
    } catch (_) { /* server without market data */ }
    return null;
  }
  const RANK_TXT = {
    en: {
      head: (k, c, p, t, d) => `Top ${k} ${c ? c + " " : ""}mutual funds in India by ${p}-year return (Direct Plan, Growth; ranked from ${t} schemes, AMFI NAVs as of ${d}):`,
      tail: "Past returns do not guarantee future returns. You can buy any of these in the NJ E-Wealth app, and an NJ partner can check which ones fit your goal and risk.",
      warm: (x, t) => `I'm loading today's returns for every mutual fund in India from AMFI${t ? ` (${x} of ${t} schemes so far)` : ""}. Ask again in a minute for the full ranking. You can buy any scheme in the NJ E-Wealth app.`,
      none: c => `I couldn't find ${c ? c + " " : ""}schemes with enough history for that period. Try another period, or ask an NJ partner. You can buy any scheme in the NJ E-Wealth app.`,
      sample: "Live market data isn't reachable from this server right now, so this list uses the WealthGenix sample schemes, not the whole Indian market.",
    },
    hi: {
      head: (k, c, p, t, d) => `${p} साल के रिटर्न के हिसाब से भारत के टॉप ${k} ${c ? c + " " : ""}म्यूचुअल फंड (डायरेक्ट प्लान, ग्रोथ; ${t} स्कीमों में से, AMFI NAV ${d} तक):`,
      tail: "पिछला रिटर्न भविष्य की गारंटी नहीं है। इनमें से कोई भी स्कीम NJ E-Wealth ऐप में खरीदें, और NJ पार्टनर बताएँगे कि आपके लक्ष्य और जोखिम के लिए कौन-सी सही है।",
      warm: (x, t) => `मैं AMFI से भारत के हर म्यूचुअल फंड का आज का रिटर्न लोड कर रहा हूँ${t ? ` (अब तक ${t} में से ${x} स्कीम)` : ""}। पूरी रैंकिंग के लिए एक मिनट बाद फिर पूछें। आप कोई भी स्कीम NJ E-Wealth ऐप में खरीद सकते हैं।`,
      none: c => `उस अवधि के लिए पर्याप्त इतिहास वाली ${c ? c + " " : ""}स्कीमें नहीं मिलीं। दूसरी अवधि आज़माएँ या NJ पार्टनर से पूछें।`,
      sample: "इस सर्वर से अभी लाइव बाज़ार डेटा नहीं मिल रहा, इसलिए यह सूची WealthGenix की सैंपल स्कीमों से है, पूरे भारतीय बाज़ार से नहीं।",
    },
    gu: {
      head: (k, c, p, t, d) => `${p} વર્ષના રિટર્ન મુજબ ભારતના ટોપ ${k} ${c ? c + " " : ""}મ્યુચ્યુઅલ ફંડ (ડાયરેક્ટ પ્લાન, ગ્રોથ; ${t} સ્કીમમાંથી, AMFI NAV ${d} સુધી):`,
      tail: "ભૂતકાળનું રિટર્ન ભવિષ્યની ગેરંટી નથી. આમાંથી કોઈ પણ સ્કીમ NJ E-Wealth ઍપમાં ખરીદો, અને NJ પાર્ટનર કહેશે કે તમારા લક્ષ્ય અને જોખમ માટે કઈ યોગ્ય છે.",
      warm: (x, t) => `હું AMFI પરથી ભારતના દરેક મ્યુચ્યુઅલ ફંડનું આજનું રિટર્ન લોડ કરી રહ્યો છું${t ? ` (અત્યાર સુધી ${t}માંથી ${x} સ્કીમ)` : ""}. આખી રેન્કિંગ માટે એક મિનિટ પછી ફરી પૂછો. તમે કોઈ પણ સ્કીમ NJ E-Wealth ઍપમાં ખરીદી શકો છો.`,
      none: c => `એ સમયગાળા માટે પૂરતા ઇતિહાસવાળી ${c ? c + " " : ""}સ્કીમ મળી નથી. બીજો સમયગાળો અજમાવો કે NJ પાર્ટનરને પૂછો.`,
      sample: "આ સર્વર પરથી હમણાં લાઇવ બજાર ડેટા મળતો નથી, એટલે આ યાદી WealthGenix ની સેમ્પલ સ્કીમમાંથી છે, આખા ભારતીય બજારમાંથી નહીં.",
    },
  };
  async function rankAnswer(rq, lang = "en") {
    const T = RANK_TXT[lang] || RANK_TXT.en, L = root.I18N;
    const r = await liveRank(rq);
    if (r && r.warming) return T.warm(r.done, r.total);
    if (r && r.list) {
      if (!r.list.length) return T.none(rq.cat);
      const d = root.XRayData && r.asOf ? root.XRayData.fmtDate(r.asOf) : r.asOf;
      return T.head(r.list.length, rq.cat || "", r.period, r.total, d) + "\n"
        + r.list.map((f, i) => `${i + 1}. ${f.name}${f.nj ? " (NJ)" : ""} (${f.category}): ${f.ret}%`).join("\n") + "\n" + T.tail;
    }
    // No market data (opened as a file, or the server can't reach AMFI): say so, then the sample list.
    const sample = lang !== "en" && L && L.rank ? L.rank(rq, lang) : rankReply(rankFunds(rq));
    return T.sample + "\n" + sample;
  }

  function offlineChat(a, q) {
    const rq = rankQuery(q);
    if (rq) return rankReply(rankFunds(rq));
    q = (q || "").toLowerCase();
    const c = Object.fromEntries(a.checks.map(x => [x.key, x]));
    const best = a.topNJ[0];
    const named = a.holdings.find(h => { const k = String(h.name || "").toLowerCase().split(/\s+/).slice(0, 2).join(" "); return k.length >= 5 && q.includes(k); });
    if (named && !/\b(fd|fds|deposit|bond)\b/.test(q)) {
      const pf = ((c.performance && c.performance.data && c.performance.data.funds) || []).find(x => x.fund === named.name);
      const share = Math.round(named.value / a.totals.value * 100);
      const perf = pf ? ` Over 3 years it returned ${pf.cagr3}% a year against ${pf.benchmarkCagr3}% for the ${pf.benchmark}, ${pf.verdict === "trailing" ? "so it is trailing its benchmark" : pf.verdict === "beating" ? "ahead of its benchmark" : "roughly in line"}.` : "";
      const sw = a.njSuggestions.find(x => x.replace === named.name);
      return `${named.name} is ₹${fmt(named.value)}, ${share}% of your portfolio.${perf}` + (sw ? ` The X-Ray suggests looking at ${sw.withName} instead (${sw.uplift || sw.reason}).` : "")
        + " This is an insight, not advice: an NJ partner can help you decide whether to keep, switch or sell it.";
    }
    if (/\b(buy|purchase|order|invest for me)\b/.test(q)) return "I can't place orders. You can buy or switch any scheme yourself in the NJ E-Wealth app, or an NJ partner can do it with you after a free call.";
    if (/partner|\bcall\b|book|talk to|advisor|adviser/.test(q)) return `Yes. Tap "Fix this with an NJ partner" to book a free call. Your partner gets this X-Ray (score ${a.score}/100) and its top actions before the call, so you don't have to explain everything again.`;
    if (/\bgold\b/.test(q)) { const g = a.mix.find(m => m.kind === "gold"); return g ? `Gold is ₹${fmt(g.value)}, ${g.share}% of your portfolio. Many planners keep gold at 5 to 10% as a hedge; Sovereign Gold Bonds or gold funds avoid making charges and storage worries.` : "Your X-Ray has no gold. Some investors keep 5 to 10% in gold as a hedge, through gold funds or Sovereign Gold Bonds."; }
    if (/overlap|same stock|duplicate/.test(q)) return c.overlap.fact + " Holding one fund per style gives you the same exposure with fewer fees. An NJ partner can suggest which one to keep.";
    if (/cost|fee|expense|ter|charge/.test(q)) return c.cost.fact + ` NJ schemes such as ${best.name} run at a ${best.ter}% expense ratio.`;
    if (/nifty|benchmark|return|perform|lag/.test(q)) return c.performance.fact + ` For comparison, ${best.name} has delivered ${best.cagr3}% a year over 3 years (past performance is not a guarantee of future returns).`;
    if (/equity|allocation|asset mix|risk/.test(q) && !/\b(fds?|bonds?|deposit)\b/.test(q)) return c.allocation.fact;
    if (/goal|target|sip|enough/.test(q)) return c.goal.fact;
    if (/save tax|tax|80c|elss|harvest|capital gain/.test(q) && c.tax) return c.tax.fact + " Your NJ partner can time the sales before 31 March.";
    if (/\bfds?\b|deposit|bond|fixed|interest|rating/.test(q)) return c.fixedIncome ? c.fixedIncome.fact + " NJ E-Wealth offers AAA-rated bonds and corporate FDs, and an NJ partner can help pick ones that mature before your goal." : "You have no FDs or bonds in this X-Ray. Add them in the form to check their real return and safety.";
    if (/ipo|share|stock|equity/.test(q) && c.concentration) return c.concentration.fact + " You can apply to IPOs and hold diversified NJ schemes in the same NJ E-Wealth app.";
    if (/risk|equity|debt|allocation|safe/.test(q)) return c.allocation.fact;
    if (/which fund|which scheme|suggest|recommend|where (should|to) (i )?invest|good fund/.test(q)) return rankReply(rankFunds(rankQuery(q, true)));
    if (/nj|switch|invest|app/.test(q)) return `Based on your X-Ray, NJ schemes worth discussing are ${a.topNJ.slice(0, 3).map(f => `${f.name} (${f.cagr3}%)`).join(", ")}. You can buy any scheme through the NJ E-Wealth app, and an NJ partner can confirm what suits you.`;
    if (/score|health|why (is|was) my|what('?s| is) wrong|explain my|my report|what should i do|do first|change anything|diversif/.test(q)) {
      const worst = a.checks.filter(x => x.severity === "high" || x.severity === "medium").sort((x, y) => y.penalty - x.penalty).slice(0, 2);
      return `Your Wealth Health Score is ${a.score}/100 (${a.grade}).` + (worst.length ? ` The biggest drags: ${worst.map(x => x.fact).join(" ")}` : " Nothing major is wrong.")
        + (a.actions[0] ? ` First step: ${a.actions[0].title}.` : "") + " An NJ partner can help you act on it.";
    }
    return `Your score is ${a.score}/100. The top fix is: ${a.actions[0] ? a.actions[0].title : "keep doing what you are doing"}. Ask me about costs, overlap, returns vs Nifty 50, allocation or your goal.`;
  }

  root.XRayAI = { health, explain, chat, chatStream, timedFetch, LIMIT, generalTopic, questionScope, isPersonal, offline, docHelp, docHelpOffline, rankQuery, rankFunds, rankIntent, rankAnswer, marketOf, foreignAnswer, get status() { return status; }, FORCE_OFFLINE };
})(window);
