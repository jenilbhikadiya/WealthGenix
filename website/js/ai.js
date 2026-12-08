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
  const FORCE_OFFLINE = params.get("demo") === "1" || location.protocol === "file:";

  let status = { live: false, model: null, checked: false };

  async function health() {
    if (FORCE_OFFLINE) { status = { live: false, model: null, checked: true }; return status; }
    try {
      const r = await fetch("api/health", { cache: "no-store" });
      const j = await r.json();
      status = { live: !!j.ai, model: j.model || null, checked: true };
    } catch (e) { status = { live: false, model: null, checked: true }; }
    return status;
  }

  // lang: "en" | "hi" | "gu". The live model writes in that language; the
  // offline writer uses the localized templates in i18n.js.
  const local = (a, lang) => (lang && lang !== "en" && root.I18N ? root.I18N.writer(a, lang) : offline(a));
  async function explain(analysis, lang = "en") {
    const base = local(analysis, lang);
    if (status.live) {
      try {
        const r = await fetch("api/xray", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ analysis, lang }),
        });
        if (r.ok) {
          const j = await r.json();
          if (j && j.ai && j.ai.headline) return { ...base, ...j.ai, insights: { ...base.insights, ...(j.ai.insights || {}) }, facts: { ...(base.facts || {}), ...(j.ai.facts || {}) }, source: "live", lang };
        }
      } catch (e) { console.warn("[X-Ray] live AI failed, using offline writer", e); }
    }
    return { ...base, source: "offline", lang };
  }

  async function chat(analysis, messages, lang = "en") {
    if (status.live) {
      try {
        const r = await fetch("api/chat", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ analysis, messages, lang }),
        });
        if (r.ok) { const j = await r.json(); if (j.reply) return j.reply; }
      } catch (e) { console.warn("[X-Ray] live chat failed", e); }
    }
    const q = messages[messages.length - 1].content;
    return lang !== "en" && root.I18N ? root.I18N.chat(analysis, q, lang) : offlineChat(analysis, q);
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
        const r = await fetch("api/doccheck", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ docs: docs.map(d => ({ name: d.name, kind: d.kind, found: d.found || [], missing: d.missing || [] })), lang }),
        });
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

  function offlineChat(a, q) {
    q = (q || "").toLowerCase();
    const c = Object.fromEntries(a.checks.map(x => [x.key, x]));
    const best = a.topNJ[0];
    if (/overlap|same stock|duplicate/.test(q)) return c.overlap.fact + " Holding one fund per style gives you the same exposure with fewer fees. An NJ partner can suggest which one to keep.";
    if (/cost|fee|expense|ter|charge/.test(q)) return c.cost.fact + ` NJ schemes such as ${best.name} run at a ${best.ter}% expense ratio.`;
    if (/nifty|benchmark|return|perform|lag/.test(q)) return c.performance.fact + ` For comparison, ${best.name} has delivered ${best.cagr3}% a year over 3 years (past performance is not a guarantee of future returns).`;
    if (/goal|target|sip|enough/.test(q)) return c.goal.fact;
    if (/tax|80c|elss|harvest|capital gain/.test(q) && c.tax) return c.tax.fact + " Your NJ partner can time the sales before 31 March.";
    if (/\bfd\b|deposit|bond|fixed|interest|rating/.test(q)) return c.fixedIncome ? c.fixedIncome.fact + " NJ E-Wealth offers AAA-rated bonds and corporate FDs, and an NJ partner can help pick ones that mature before your goal." : "You have no FDs or bonds in this X-Ray. Add them in the form to check their real return and safety.";
    if (/ipo|share|stock|equity/.test(q) && c.concentration) return c.concentration.fact + " You can apply to IPOs and hold diversified NJ schemes in the same NJ E-Wealth app.";
    if (/risk|equity|debt|allocation|safe/.test(q)) return c.allocation.fact;
    if (/nj|switch|invest|app|which fund|suggest|recommend/.test(q)) return `Based on your X-Ray, schemes worth discussing are ${a.topNJ.slice(0, 3).map(f => `${f.name} (${f.cagr3}%)`).join(", ")}. You can invest through the NJ E-Wealth app, and an NJ partner can confirm what suits you.`;
    if (/score|health/.test(q)) return `Your Wealth Health Score is ${a.score}/100 (${a.grade}). The biggest drag is ${a.checks.slice().sort((x, y) => y.penalty - x.penalty)[0].title.toLowerCase()}.`;
    return `Your score is ${a.score}/100. The top fix is: ${a.actions[0] ? a.actions[0].title : "keep doing what you are doing"}. Ask me about costs, overlap, returns vs Nifty 50, allocation or your goal.`;
  }

  root.XRayAI = { health, explain, chat, offline, docHelp, docHelpOffline, get status() { return status; }, FORCE_OFFLINE };
})(window);
