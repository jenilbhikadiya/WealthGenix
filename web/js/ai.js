/* ==========================================================================
   NJ WealthGenix — AI layer (browser side)
   Calls the local server, which forwards to the self-hosted model with the
   agent file as its system prompt. The REPORT falls back to a deterministic
   offline writer when no model is reachable (or with ?demo=1). The CHAT never
   does: every chat answer comes from the model, and without one the chat
   says the AI server is not responding.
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
  // Every chat answer comes from the AI model. There are no built-in answers:
  // when no model is connected, or it fails or goes quiet, the chat says the
  // AI server is not responding (an error with Retry), so testing shows
  // exactly how well the model itself answers.
  const noModelError = () => { const e = new Error("No AI model is connected"); e.noModel = true; return e; };
  const serverError = (why, status) => { const e = new Error(why || "The AI server did not answer"); e.server = true; if (status) e.status = status; return e; };
  async function chat(analysis, messages, lang = "en", opts = {}) {
    await ensureLive();
    if (!status.live) { logLocal(messages[messages.length - 1].content, "no answer: chat showed 'AI server not responding'", "", "no AI model connected when the page checked"); throw noModelError(); }
    let r;
    try {
      r = await timedFetch("api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: opts.signal,
        body: JSON.stringify({ analysis, messages, lang }),
      }, LIMIT.chatFirst);
    } catch (e) { if (e.name === "AbortError" || e.timeout) throw e; throw serverError(e.message); }
    if (!r.ok) throw serverError("AI error " + r.status, r.status);
    const j = await r.json().catch(() => ({}));
    if (!j.reply || !String(j.reply).trim()) throw serverError("empty reply");
    return j.reply;
  }

  // Streaming chat for the Ask WealthGenix sheet. analysis may be null (no
  // scan run yet): the model then answers general questions. onToken gets
  // each piece of text as it arrives. Throws when no model is connected
  // (error.noModel), when the server or model fails (error.server) or goes
  // quiet for too long (error.timeout), so the chat shows "AI server not
  // responding" with Retry. Aborting opts.signal (the Stop button) ends the
  // stream at once with an AbortError, and the server cancels the model call.
  async function chatStream(analysis, messages, lang = "en", onToken = () => {}, opts = {}) {
    const outer = opts.signal;
    if (outer && outer.aborted) throw abortError();
    await ensureLive();
    if (!status.live) { logLocal(messages[messages.length - 1].content, "no answer: chat showed 'AI server not responding'", "", "no AI model connected when the page checked"); throw noModelError(); }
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
    const fail = e => (timedOut ? timeoutError() : outer && outer.aborted ? abortError() : serverError(e && e.message));
    let text = "";
    try {
      const r = await fetch("api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: ctrl.signal,
        body: JSON.stringify({ analysis, messages, lang, stream: true }),
      }).catch(e => { throw fail(e); });
      if (!r.ok) throw serverError("AI error " + r.status, r.status);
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
      if (!text.trim()) throw serverError("empty reply");
      return text;
    } catch (e) {
      if (e.name === "AbortError" || (outer && outer.aborted)) throw e.name === "AbortError" ? e : abortError();
      // The model stopped part-way: keep what had arrived, marked as cut off.
      if (text.trim()) { if (opts.onNote) opts.onNote("cut"); return text; }
      throw e.server || e.timeout || e.offline ? e : serverError(e && e.message);
    } finally {
      clearTimeout(timer);
      if (outer) outer.removeEventListener("abort", onAbort);
    }
  }
  // Tell the server's terminal log about a chat message the browser handled
  // itself (a chart, or "AI server not responding"). The server prints it with its source.
  function logLocal(question, source, answer, why) {
    if (FORCE_OFFLINE) return;
    const chat = (root.NJRoles && root.NJRoles.role) || "general";
    try {
      fetch("api/chatlog", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat, question: String(question || "").slice(0, 500), source, answer: String(answer || "").slice(0, 3000), why }) }).catch(() => {});
    } catch (_) { /* logging must never break the chat */ }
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
      // Say the NJ part is doing well only when it is, and "the rest" is leaking only when it is.
      const njLags = a.njUnderperformers.length > 0, others = trailing.filter(p => !p.nj).length, extra = c.cost.data.extraPerYear;
      const costly = extra > 0 ? `Your funds carry ₹${fmt(extra)} a year in excess fees` : "Your fund costs are in line with similar funds";
      headline = `${first}, your portfolio scores ${a.score}/100${!a.actions.length ? ", with nothing big to fix." : njLags || !others ? `. ${a.actions.length === 1 ? "One fix" : `${Math.min(3, a.actions.length)} fixes`} would make it stronger.` : ". Your NJ fund is pulling its weight; the rest is leaking value."}`;
      summary = `${a.njShare}% of your money is with NJ${njLags ? "" : " and it is doing well"}. ${costly}${trailing.length ? ` and ${trailing.length} ${trailing.length === 1 ? "holding trails" : "holdings trail"} the benchmark` : ""}.`;
      nj_message = `Bring the rest under one roof: an NJ advisor can help you invest in any scheme and pick better options for the funds that are leaking value. Contact an NJ advisor for free and grow your portfolio.`;
    } else {
      const leaks = Math.min(3, a.actions.length), extra = c.cost.data.extraPerYear;
      headline = `${first}, your portfolio scores ${a.score}/100, ${leaks ? `and we found ${leaks} money leak${leaks > 1 ? "s" : ""}.` : "with nothing big to fix."}`;
      summary = `You hold ${a.totals.funds} ${a.mix && a.mix.length > 1 ? "investments" : "funds"} worth ₹${fmt(a.totals.value)}. ${trailing.length ? `${trailing.length} ${trailing.length === 1 ? "trails" : "trail"} the ${trailing[0].benchmark}, ` : ""}${c.overlap.data.pairs.length ? "several own the same stocks, " : ""}${c.fixedIncome && c.fixedIncome.severity !== "good" ? "some FDs or bonds earn less than inflation after tax or carry credit risk, " : ""}${c.concentration && c.concentration.severity !== "good" ? "a few stock or IPO bets carry too much weight, " : ""}${extra > 0 ? `and you pay about ₹${fmt(extra)} a year more than you need to.` : "and your fund costs are in line with similar funds."}`.replace(/\. and /, ". ").replace(/\. ([a-z])/, (m, x) => ". " + x.toUpperCase());
      nj_message = leaks ? `An NJ advisor can fix this in one conversation and help you invest in any scheme, from any fund house. Contact an NJ advisor for free and grow your portfolio.`
        : `Keep it that way: an NJ advisor can review it once a year and help you invest more, in any scheme from any fund house.`;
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
        : !perf.length ? "None of your holdings has a return to compare with a benchmark yet."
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
    while (actions.length < 3) {
      const pad = [
        { title: "Step up your SIP by 10% each year", why: "A yearly step-up keeps the plan ahead of inflation and salary growth." },
        { title: a.status === "non_nj" ? "Review once a year with an NJ advisor" : "Review once a year with your NJ partner", why: "A short annual review keeps your mix matched to your goal." },
        { title: "Keep 6 months of expenses aside", why: "Money you can reach at once means a surprise never forces you to sell at a bad time." },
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


  root.XRayAI = { health, ensureLive, logLocal, explain, chat, chatStream, timedFetch, LIMIT, questionScope, isPersonal, offline, docHelp, docHelpOffline, rankQuery, rankIntent, isAum, marketOf, get status() { return status; }, FORCE_OFFLINE };
})(window);
