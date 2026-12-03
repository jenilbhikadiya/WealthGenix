/* ==========================================================================
   NJ Wealth X-Ray — rules engine
   Deterministic maths only. The AI layer explains these numbers; it never
   invents them. Pure functions, no DOM access, so it also runs in Node.
   ========================================================================== */
(function (root) {
  "use strict";

  const round = (n, d = 0) => { const p = Math.pow(10, d); return Math.round(n * p) / p; };
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

  function fundById(cfg, id) { return cfg.funds.find(f => f.id === id); }

  // Suggested maximum equity share for a goal this many years away.
  function recommendedEquity(years) {
    if (years <= 2) return 0.2;
    if (years <= 3) return 0.35;
    if (years <= 5) return 0.55;
    if (years <= 7) return 0.7;
    return 0.8;
  }

  // Future value of a lump sum plus a monthly SIP.
  function futureValue(corpus, monthlySip, annualRate, years) {
    const r = annualRate / 100;
    const m = r / 12, n = years * 12;
    const lump = corpus * Math.pow(1 + r, years);
    const sip = m === 0 ? monthlySip * n : monthlySip * ((Math.pow(1 + m, n) - 1) / m) * (1 + m);
    return lump + sip;
  }

  function cagr(invested, value, years) {
    if (!invested || !years) return 0;
    return (Math.pow(value / invested, 1 / years) - 1) * 100;
  }

  function overlapPct(a, b) {
    if (!a.top.length || !b.top.length) return 0;
    const set = new Set(a.top);
    const common = b.top.filter(s => set.has(s));
    return { pct: round(common.length / Math.min(a.top.length, b.top.length) * 100), common };
  }

  function analyse(input, cfg) {
    cfg = cfg || root.XRAY_CONFIG;
    const holdings = input.holdings
      .map(h => ({ ...h, f: fundById(cfg, h.fund) }))
      .filter(h => h.f && h.value > 0);

    const totalValue = holdings.reduce((s, h) => s + h.value, 0);
    const totalInvested = holdings.reduce((s, h) => s + h.invested, 0);
    const njValue = holdings.filter(h => h.f.nj).reduce((s, h) => s + h.value, 0);
    const njShare = totalValue ? njValue / totalValue : 0;
    const status = njShare >= 0.95 ? "nj_client" : njShare > 0 ? "mixed" : "non_nj";

    // ---------------------------------------------------------- Cost
    const costRows = holdings.map(h => {
      const median = cfg.categoryTER[h.f.category] ?? 1.0;
      const excessPct = Math.max(0, h.f.ter - median);
      return { fund: h.f.name, nj: h.f.nj, ter: h.f.ter, median, extraPerYear: round(h.value * excessPct / 100) };
    });
    const extraCost = costRows.reduce((s, r) => s + r.extraPerYear, 0);
    const extra10y = round(extraCost * ((Math.pow(1.12, 10) - 1) / 0.12)); // compounded drag
    const wTER = totalValue ? holdings.reduce((s, h) => s + h.f.ter * h.value, 0) / totalValue : 0;
    const costPenalty = clamp((extraCost / Math.max(totalValue, 1)) * 100 * 10, 0, 20);

    // ---------------------------------------------------------- Overlap
    const pairs = [];
    for (let i = 0; i < holdings.length; i++)
      for (let j = i + 1; j < holdings.length; j++) {
        const o = overlapPct(holdings[i].f, holdings[j].f);
        if (o && o.pct >= 50) pairs.push({ a: holdings[i].f.name, b: holdings[j].f.name, pct: o.pct, common: o.common.slice(0, 5) });
      }
    pairs.sort((x, y) => y.pct - x.pct);
    const overlapFunds = new Set(pairs.flatMap(p => [p.a, p.b]));
    const overlapPenalty = clamp(pairs.reduce((s, p) => s + (p.pct - 40) / 15, 0), 0, 15);

    // ---------------------------------------------------------- Performance
    const perf = holdings.map(h => {
      const bm = cfg.benchmarks[h.f.type] || cfg.benchmarks.equity;
      const gap = round(h.f.cagr3 - bm.cagr3, 1);
      const verdict = gap >= 1 ? "beating" : gap > -1.5 ? "in_line" : "trailing";
      // What the same money would be worth today at the benchmark's return.
      const atBenchmark = h.invested * Math.pow(1 + bm.cagr3 / 100, h.years || 3);
      return {
        id: h.f.id, fund: h.f.name, nj: h.f.nj, category: h.f.category, type: h.f.type,
        live: !!h.f.isLive, asOf: h.f.asOf || null, stale: !!h.f.stale,
        cagr3: h.f.cagr3, benchmark: bm.name, benchmarkCagr3: bm.cagr3, gap, verdict,
        value: h.value, invested: h.invested, ownCagr: round(cagr(h.invested, h.value, h.years || 3), 1),
        missedGain: Math.max(0, round(atBenchmark - h.value)),
      };
    });
    const trailing = perf.filter(p => p.verdict === "trailing");
    const missedGain = trailing.reduce((s, p) => s + p.missedGain, 0);
    const perfPenalty = clamp(trailing.reduce((s, p) => s + Math.abs(p.gap) * (p.value / totalValue) * 3, 0) + trailing.length * 1.5, 0, 25);

    // ---------------------------------------------------------- Allocation
    const equityShare = totalValue ? holdings.reduce((s, h) => s + h.f.equity * h.value, 0) / totalValue : 0;
    const recEq = recommendedEquity(input.goal.years);
    const allocGap = equityShare - recEq;
    const allocVerdict = allocGap > 0.1 ? "too_aggressive" : allocGap < -0.35 && input.goal.years > 7 ? "too_conservative" : "ok";
    const allocPenalty = allocVerdict === "ok" ? 0 : clamp(Math.abs(allocGap) * 16, 0, 20);

    // ---------------------------------------------------------- Goal gap
    const expRate = equityShare * cfg.expectedReturn.equity + (1 - equityShare) * cfg.expectedReturn.debt;
    const projected = futureValue(totalValue, input.sip || 0, expRate, input.goal.years);
    const progress = projected / input.goal.amount;
    const shortfall = Math.max(0, input.goal.amount - projected);
    const r = expRate / 100 / 12, n = input.goal.years * 12;
    const extraSip = shortfall > 0 ? round(shortfall / (((Math.pow(1 + r, n) - 1) / r) * (1 + r)), -2) : 0;
    const goalPenalty = progress >= 1 ? 0 : clamp((1 - progress) * 20, 0, 20);

    // ---------------------------------------------------------- Score
    const score = Math.round(clamp(100 - costPenalty - overlapPenalty - perfPenalty - allocPenalty - goalPenalty, 5, 99));
    const grade = score >= 80 ? "Healthy" : score >= 65 ? "Fair" : score >= 45 ? "Needs attention" : "At risk";

    const sev = p => (p >= 10 ? "high" : p >= 4 ? "medium" : p > 0 ? "low" : "good");
    const checks = [
      { key: "cost", title: "Cost", severity: sev(costPenalty), penalty: round(costPenalty, 1),
        metric: extraCost, metricLabel: "extra cost per year",
        fact: extraCost > 0
          ? `Your funds cost about ₹${fmt(extraCost)} a year more than the category median (≈₹${fmt(extra10y)} over 10 years).`
          : `Your weighted expense ratio of ${round(wTER, 2)}% is at or below category medians.`,
        data: { weightedTER: round(wTER, 2), extraPerYear: extraCost, extraOver10y: extra10y, rows: costRows } },
      { key: "overlap", title: "Overlap", severity: sev(overlapPenalty), penalty: round(overlapPenalty, 1),
        metric: pairs.length ? pairs[0].pct : 0, metricLabel: "highest overlap",
        fact: pairs.length
          ? `${overlapFunds.size} of your ${holdings.length} funds hold mostly the same stocks (up to ${pairs[0].pct}% overlap).`
          : `Your funds hold different stocks, so you are genuinely diversified.`,
        data: { pairs } },
      { key: "performance", title: "Performance", severity: sev(perfPenalty), penalty: round(perfPenalty, 1),
        metric: trailing.length, metricLabel: "funds trailing benchmark",
        fact: trailing.length
          ? `${trailing.length} fund${trailing.length > 1 ? "s have" : " has"} trailed the benchmark over 3 years (worst: ${worst(trailing).fund} at ${worst(trailing).cagr3}% vs ${worst(trailing).benchmark} ${worst(trailing).benchmarkCagr3}%).`
          : `Every fund is keeping pace with or beating its benchmark over 3 years.`,
        data: { funds: perf, missedGain } },
      { key: "allocation", title: "Allocation", severity: sev(allocPenalty), penalty: round(allocPenalty, 1),
        metric: round(equityShare * 100), metricLabel: "equity share",
        fact: allocVerdict === "too_aggressive"
          ? `You are ${round(equityShare * 100)}% in equity, but your goal is ${input.goal.years} year${input.goal.years > 1 ? "s" : ""} away (suggested: up to ${round(recEq * 100)}%).`
          : allocVerdict === "too_conservative"
            ? `You are only ${round(equityShare * 100)}% in equity for a goal ${input.goal.years} years away (suggested: about ${round(recEq * 100)}%).`
            : `Your ${round(equityShare * 100)}% equity mix suits a goal ${input.goal.years} years away.`,
        data: { equity: round(equityShare * 100), debt: round((1 - equityShare) * 100), recommendedEquity: round(recEq * 100), verdict: allocVerdict } },
      { key: "goal", title: "Goal gap", severity: sev(goalPenalty), penalty: round(goalPenalty, 1),
        metric: round(Math.min(progress, 9.99) * 100), metricLabel: "of goal reached",
        fact: progress >= 1
          ? `At your current SIP you are on track to reach ${round(progress * 100)}% of your ${input.goal.name.toLowerCase()} goal.`
          : `At your current SIP you reach about ${round(progress * 100)}% of your ${input.goal.name.toLowerCase()} goal; adding about ₹${fmt(extraSip)} a month closes the gap.`,
        data: { goal: input.goal, projected: round(projected), progress: round(progress * 100), shortfall: round(shortfall), extraSipNeeded: extraSip, expectedReturn: round(expRate, 1) } },
    ];

    // ---------------------------------------------------------- NJ recommendations
    const njSuggestions = [];
    const seen = new Set();
    perf.forEach(p => {
      if (p.nj) return;
      const overlapping = overlapFunds.has(p.fund);
      const costly = (costRows.find(c => c.fund === p.fund) || {}).extraPerYear > 0;
      if (p.verdict !== "trailing" && !overlapping && !costly) return;
      const alt = fundById(cfg, cfg.njAlternatives[p.category]);
      if (!alt || alt.cagr3 <= p.cagr3) return;
      njSuggestions.push({ replace: p.fund, replaceCagr3: p.cagr3, with: alt.id, withName: alt.name,
        withCagr3: alt.cagr3, withTer: alt.ter, upliftPct: round(alt.cagr3 - p.cagr3, 1),
        reason: p.verdict === "trailing" ? "trailing benchmark" : overlapping ? "duplicate holdings" : "high cost" });
      seen.add(alt.id);
    });
    const njUnderperformers = perf.filter(p => p.nj && p.verdict === "trailing");
    const topNJ = cfg.funds.filter(f => f.nj).sort((a, b) => b.cagr3 - a.cagr3);

    // Top 3 actions, ranked by penalty.
    const actions = checks.filter(c => c.penalty > 0).sort((a, b) => b.penalty - a.penalty).slice(0, 3).map(c => {
      switch (c.key) {
        case "cost": return { key: c.key, title: `Cut ₹${fmt(extraCost)}/yr in excess fees`, detail: "Move high-cost schemes to lower-cost alternatives in the same category." };
        case "overlap": return { key: c.key, title: `Merge ${overlapFunds.size} look-alike funds`, detail: "Hold one fund per style instead of several that own the same stocks." };
        case "performance": return { key: c.key, title: `Replace ${trailing.length} lagging fund${trailing.length > 1 ? "s" : ""}`, detail: `Together they are about ₹${fmt(missedGain)} behind what the benchmark would have earned.` };
        case "allocation": return { key: c.key, title: allocVerdict === "too_aggressive" ? `De-risk toward ${round(recEq * 100)}% equity` : `Raise equity toward ${round(recEq * 100)}%`, detail: "Rebalance so the portfolio matches when you need the money." };
        case "goal": return { key: c.key, title: `Add ₹${fmt(extraSip)}/month to your SIP`, detail: `That closes the gap on your ${input.goal.name.toLowerCase()} goal.` };
      }
    });

    return {
      investor: { name: input.name, age: input.age, city: input.city || "", goal: input.goal, sip: input.sip },
      status, njShare: round(njShare * 100),
      totals: { value: totalValue, invested: totalInvested, gain: totalValue - totalInvested,
                gainPct: totalInvested ? round((totalValue / totalInvested - 1) * 100, 1) : 0, funds: holdings.length },
      score, grade, checks, actions, njSuggestions, njUnderperformers,
      topNJ: topNJ.map(f => ({ id: f.id, name: f.name, category: f.category, cagr3: f.cagr3, cagr5: f.cagr5, ter: f.ter, risk: f.risk })),
      holdings: holdings.map(h => ({ id: h.f.id, name: h.f.name, amc: h.f.amc, nj: h.f.nj, category: h.f.category, value: h.value, invested: h.invested, equity: h.f.equity })),
      benchmarks: cfg.benchmarks,
      data: (() => {
        const ds = cfg.dataStatus || { mode: "illustrative", sources: cfg.referenceSources || [] };
        const live = holdings.filter(h => h.f.isLive).map(h => h.f.name);
        const notLive = holdings.filter(h => !h.f.isLive).map(h => h.f.name);
        return { mode: ds.mode, asOf: ds.asOf || null, benchmarkLive: !!(cfg.benchmarks.equity && cfg.benchmarks.equity.isLive),
          liveFunds: live, illustrativeFunds: notLive, terSource: "category medians and scheme factsheets in config (update monthly)",
          sources: ds.sources || [] };
      })(),
    };
  }

  function worst(list) { return list.slice().sort((a, b) => a.gap - b.gap)[0]; }

  function fmt(n) {
    n = Math.round(n);
    if (Math.abs(n) >= 1e7) return (n / 1e7).toFixed(2).replace(/\.?0+$/, "") + " Cr";
    if (Math.abs(n) >= 1e5) return (n / 1e5).toFixed(2).replace(/\.?0+$/, "") + " L";
    return n.toLocaleString("en-IN");
  }

  const api = { analyse, fmt, futureValue, recommendedEquity };
  root.XRayEngine = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
