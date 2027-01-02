/* ==========================================================================
   NJ WealthGenix — rules engine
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

  const KIND_LABEL = { mf: "Mutual funds", stock: "Stocks", ipo: "IPOs", bond: "Bonds", fd: "Fixed deposits", gold: "Gold" };
  const LOW_RATINGS = ["A", "BBB", "Below BBB", "Unrated"];

  // Mutual fund breakdown for the two fund charts: SEBI asset class (equity,
  // debt, hybrid, commodities) and the scheme's own category (flexi cap, mid
  // cap, gold, silver, healthcare...). Read from the scheme's category, SEBI
  // category and name, so live AMFI schemes are sorted the same way.
  function fundText(f) { return `${f.category || ""} ${f.sebiCategory || ""} ${f.name || ""}`.toLowerCase(); }
  function metalOf(f) { const x = fundText(f); return /\bsilver\b/.test(x) ? "Silver" : /\bgold\b/.test(x) ? "Gold" : ""; }
  function mfAssetClass(f) {
    if (metalOf(f)) return "Commodities";
    const sc = `${f.category || ""} ${f.sebiCategory || ""}`.toLowerCase();
    if (/arbitrage|hybrid|balanced|dynamic asset|multi asset|equity savings|aggressive|conservative/.test(sc) || f.type === "hybrid") return "Hybrid";
    if (/overnight|liquid|money market|bond|debt|gilt|duration|credit|banking and psu|floater|fixed maturity/.test(sc) || f.type === "debt") return "Debt";
    if (/fund of funds|fof|overseas|international/.test(sc)) return "Other";
    return "Equity";
  }
  const THEMES = [[/pharma|health/, "Healthcare"], [/bank|financial/, "Banking & financial"], [/technology|digital|\bit\b|tech/, "Technology"],
    [/infra/, "Infrastructure"], [/consum|fmcg/, "Consumption"], [/manufactur/, "Manufacturing"], [/psu|public sector/, "PSU"], [/esg/, "ESG"]];
  function mfCategory(f) {
    const metal = metalOf(f);
    if (metal) return metal;
    const c = f.category || "Other";
    if (/thematic|sectoral/i.test(`${c} ${f.sebiCategory || ""}`)) {
      const hit = THEMES.find(([re]) => re.test((f.name || "").toLowerCase()));
      return hit ? hit[1] : "Thematic";
    }
    return c;
  }

  // Turn any holding (mutual fund, stock, IPO, bond, FD, gold) into one shape.
  // `f` describes the instrument; `nj` means an NJ scheme or held through NJ.
  function normalise(h, cfg) {
    const kind = h.kind || "mf";
    if (kind === "mf") {
      const f = fundById(cfg, h.fund);
      return f ? { ...h, kind, f: { ...f, nj: f.nj || !!h.viaNJ, assetClass: KIND_LABEL.mf } } : null;
    }
    const yrs = h.years || 1;
    const own = yrs >= 1 ? cagr(h.invested, h.value, yrs) : (h.invested ? (h.value / h.invested - 1) * 100 : 0);
    const base = { id: `${kind}:${h.name}`, name: h.name || KIND_LABEL[kind], amc: h.issuer || "", nj: !!h.viaNJ,
      assetClass: KIND_LABEL[kind], ter: 0, noCost: true, top: [], risk: "", entered: true };
    if (kind === "stock" || kind === "ipo")
      return { ...h, kind, f: { ...base, category: kind === "ipo" ? "IPO" : "Direct equity", type: "equity", equity: 1, cagr3: round(own, 1), top: [h.name] } };
    if (kind === "gold")
      return { ...h, kind, f: { ...base, category: "Gold", type: "gold", equity: 0, cagr3: round(own, 1) } };
    // bond / fd: the coupon or deposit rate is the return
    return { ...h, kind, f: { ...base, category: kind === "fd" ? (h.rating === "Bank" ? "Bank FD" : "Corporate FD") : "Bond",
      type: "debt", equity: 0, cagr3: +h.rate || 0, rating: h.rating || "Unrated", maturity: +h.maturity || 0 } };
  }

  function overlapPct(a, b) {
    if (!a.top.length || !b.top.length) return 0;
    const set = new Set(a.top);
    const common = b.top.filter(s => set.has(s));
    return { pct: round(common.length / Math.min(a.top.length, b.top.length) * 100), common };
  }

  function analyse(input, cfg) {
    cfg = cfg || root.XRAY_CONFIG;
    const holdings = input.holdings.map(h => normalise(h, cfg)).filter(h => h && h.value > 0);
    const mfs = holdings.filter(h => h.kind === "mf");
    const ref = cfg.referenceRates || { inflation: 4.5, taxSlab: 30, dicgcLimit: 500000 };
    const goal = { ...input.goal, name: (input.goal && input.goal.name) || "Goal", years: Math.max(1, +(input.goal && input.goal.years) || 1), amount: Math.max(1, +(input.goal && input.goal.amount) || 1) };
    input = { ...input, goal };
    const slab = input.taxSlab != null ? +input.taxSlab : ref.taxSlab;

    const totalValue = holdings.reduce((s, h) => s + h.value, 0);
    const totalInvested = holdings.reduce((s, h) => s + h.invested, 0);
    const njValue = holdings.filter(h => h.f.nj).reduce((s, h) => s + h.value, 0);
    const njShare = totalValue ? njValue / totalValue : 0;
    const status = njShare >= 0.95 ? "nj_client" : njShare > 0 ? "mixed" : "non_nj";

    // ---------------------------------------------------------- Cost
    const costRows = mfs.map(h => {
      const median = cfg.categoryTER[h.f.category] ?? 1.0;
      const excessPct = Math.max(0, h.f.ter - median);
      return { fund: h.f.name, nj: h.f.nj, ter: h.f.ter, median, extraPerYear: round(h.value * excessPct / 100) };
    });
    const extraCost = costRows.reduce((s, r) => s + r.extraPerYear, 0);
    const extra10y = round(extraCost * ((Math.pow(1.12, 10) - 1) / 0.12)); // compounded drag
    const mfValue = mfs.reduce((s, h) => s + h.value, 0);
    const wTER = mfValue ? mfs.reduce((s, h) => s + h.f.ter * h.value, 0) / mfValue : 0;
    const costPenalty = clamp((extraCost / Math.max(totalValue, 1)) * 100 * 10, 0, 20);

    // ---------------------------------------------------------- Overlap
    const pairs = [];
    for (let i = 0; i < mfs.length; i++)
      for (let j = i + 1; j < mfs.length; j++) {
        if (mfs[i].f.id === mfs[j].f.id) continue; // same scheme held twice (e.g. two family members)
        const o = overlapPct(mfs[i].f, mfs[j].f);
        if (o && o.pct >= 50) pairs.push({ a: mfs[i].f.name, b: mfs[j].f.name, pct: o.pct, common: o.common.slice(0, 5) });
      }
    pairs.sort((x, y) => y.pct - x.pct);
    // Every pair, for the overlap heatmap: the 8 largest distinct funds.
    const uniq = [];
    mfs.slice().sort((x, y) => y.value - x.value).forEach(h => { if (h.f.top.length && !uniq.some(u => u.f.id === h.f.id)) uniq.push(h); });
    const mx = uniq.slice(0, 8);
    const matrix = { funds: mx.map(h => h.f.name), pct: mx.map(a => mx.map(b => (a === b ? 100 : (overlapPct(a.f, b.f) || { pct: 0 }).pct || 0))) };
    const overlapFunds = new Set(pairs.flatMap(p => [p.a, p.b]));
    const overlapPenalty = clamp(pairs.reduce((s, p) => s + (p.pct - 40) / 15, 0), 0, 15);

    // ---------------------------------------------------------- Performance
    // Only holdings with a return to compare: not a scheme with under 3 years of
    // history, nor a share whose purchase cost or date the statement doesn't give.
    const comparable = h => (h.kind === "mf" ? !h.f.noRecord : ["stock", "ipo"].includes(h.kind) && h.invested > 0 && h.costKnown !== false && h.yearsKnown !== false);
    const perf = holdings.filter(comparable).map(h => {
      const bm = cfg.benchmarks[h.f.type] || cfg.benchmarks.equity;
      const gap = round(h.f.cagr3 - bm.cagr3, 1);
      const verdict = gap >= 1 ? "beating" : gap > -1.5 ? "in_line" : "trailing";
      // What the same money would be worth today at the benchmark's return.
      const atBenchmark = h.invested * Math.pow(1 + bm.cagr3 / 100, h.years || 3);
      return {
        id: h.f.id, fund: h.f.name, nj: h.f.nj, category: h.f.category, type: h.f.type, kind: h.kind,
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
    const expRate = round(equityShare * cfg.expectedReturn.equity + (1 - equityShare) * cfg.expectedReturn.debt, 1); // the rate the report shows
    const projected = futureValue(totalValue, input.sip || 0, expRate, input.goal.years);
    const progress = projected / input.goal.amount;
    const shortfall = Math.max(0, input.goal.amount - projected);
    const r = expRate / 100 / 12, n = input.goal.years * 12;
    const extraSip = shortfall > 0 ? round(shortfall / (((Math.pow(1 + r, n) - 1) / r) * (1 + r)), -2) : 0;
    const goalPenalty = progress >= 1 ? 0 : clamp((1 - progress) * 20, 0, 20);

    // ---------------------------------------------------------- Fixed income (FDs, bonds)
    const fixed = holdings.filter(h => h.kind === "fd" || h.kind === "bond");
    const fixedValue = fixed.reduce((s, h) => s + h.value, 0);
    const fiRows = fixed.map(h => {
      const postTax = round(h.f.cagr3 * (1 - slab / 100), 2);
      return { name: h.f.name, kind: h.kind, nj: h.f.nj, value: h.value, rate: h.f.cagr3, postTax, real: round(postTax - ref.inflation, 2),
        rating: h.f.rating, maturity: h.f.maturity, issuer: h.issuer || h.f.name,
        lowRating: LOW_RATINGS.includes(h.f.rating), beyondGoal: h.f.maturity > input.goal.years };
    });
    const belowInflation = fiRows.filter(r => r.real < 0);
    const lowRated = fiRows.filter(r => r.lowRating);
    const beyondGoal = fiRows.filter(r => r.beyondGoal);
    const perBank = {};
    fiRows.filter(r => r.kind === "fd" && r.rating === "Bank").forEach(r => { perBank[r.issuer] = (perBank[r.issuer] || 0) + r.value; });
    const uninsured = Object.entries(perBank).filter(([, v]) => v > ref.dicgcLimit).map(([bank, v]) => ({ bank, value: v, uninsured: v - ref.dicgcLimit }));
    const share = list => totalValue ? list.reduce((s, r) => s + r.value, 0) / totalValue : 0;
    const fiPenalty = clamp(share(belowInflation) * 12 + share(lowRated) * 30 + beyondGoal.length * 1.5 + uninsured.length * 1.5, 0, 15);
    const fiIssues = [
      belowInflation.length && `${belowInflation.length} earn${belowInflation.length > 1 ? "" : "s"} less than inflation after tax`,
      lowRated.length && `${lowRated.length} rated A or below`,
      uninsured.length && `₹${fmt(uninsured.reduce((s, u) => s + u.uninsured, 0))} above the ₹${fmt(ref.dicgcLimit)} DICGC cover`,
      beyondGoal.length && `${beyondGoal.length} mature${beyondGoal.length > 1 ? "" : "s"} after your goal date`,
    ].filter(Boolean);

    // ---------------------------------------------------------- Concentration (stocks, IPOs)
    const direct = holdings.filter(h => h.kind === "stock" || h.kind === "ipo");
    const bigOnes = direct.filter(h => h.value / totalValue > 0.1).map(h => ({ name: h.f.name, share: round(h.value / totalValue * 100) }));
    const ipoShare = share(holdings.filter(h => h.kind === "ipo"));
    const doubled = direct.map(h => ({ name: h.f.name, funds: mfs.filter(m => m.f.top.includes(h.name)).map(m => m.f.name) })).filter(d => d.funds.length);
    const ipoLosers = holdings.filter(h => h.kind === "ipo" && h.value < h.invested).map(h => ({ name: h.f.name, lossPct: round((1 - h.value / h.invested) * 100) }));
    const concPenalty = clamp(bigOnes.reduce((s, b) => s + (b.share - 10) * 0.6, 0) + Math.max(0, ipoShare - 0.1) * 40 + doubled.length * 1.5 + ipoLosers.length * 1.5, 0, 15);
    const concIssues = [
      bigOnes.length && `${bigOnes.map(b => `${b.name} is ${b.share}%`).join(", ")} of your portfolio`,
      ipoShare > 0.1 && `IPOs are ${round(ipoShare * 100)}% of your money`,
      ipoLosers.length && `${ipoLosers.length} IPO${ipoLosers.length > 1 ? "s are" : " is"} below the issue price`,
      doubled.length && `${doubled.map(d => d.name).join(", ")} also sit${doubled.length > 1 ? "" : "s"} inside your funds`,
    ].filter(Boolean);

    // ---------------------------------------------------------- Score
    const score = Math.round(clamp(100 - costPenalty - overlapPenalty - perfPenalty - allocPenalty - goalPenalty - fiPenalty - concPenalty, 5, 99));
    const grade = score >= 80 ? "Healthy" : score >= 65 ? "Fair" : score >= 45 ? "Needs attention" : "At risk";

    const sev = p => (p >= 10 ? "high" : p >= 4 ? "medium" : p > 0 ? "low" : "good");
    const checks = [
      { key: "cost", max: 20, title: "Cost", severity: sev(costPenalty), penalty: round(costPenalty, 1),
        metric: extraCost, metricLabel: "extra cost per year",
        fact: extraCost > 0
          ? `Your funds cost about ₹${fmt(extraCost)} a year more than the category median (≈₹${fmt(extra10y)} over 10 years).`
          : `Your weighted expense ratio of ${round(wTER, 2)}% is at or below category medians.`,
        data: { weightedTER: round(wTER, 2), extraPerYear: extraCost, extraOver10y: extra10y, rows: costRows } },
      { key: "overlap", max: 15, title: "Overlap", severity: sev(overlapPenalty), penalty: round(overlapPenalty, 1),
        metric: pairs.length ? pairs[0].pct : 0, metricLabel: "highest overlap",
        fact: pairs.length
          ? `${overlapFunds.size} of your ${new Set(mfs.map(h => h.f.id)).size} funds hold mostly the same stocks (up to ${pairs[0].pct}% overlap).`
          : `Your funds hold different stocks, so you are genuinely diversified.`,
        data: { pairs, matrix } },
      { key: "performance", max: 25, title: "Performance", severity: sev(perfPenalty), penalty: round(perfPenalty, 1),
        metric: trailing.length, metricLabel: trailing.some(t => t.kind && t.kind !== "mf") ? "holdings trailing benchmark" : "funds trailing benchmark",
        fact: trailing.length
          ? `${trailing.length} ${trailing.some(t => t.kind && t.kind !== "mf") ? "holding" : "fund"}${trailing.length > 1 ? "s have" : " has"} trailed the benchmark${trailing.every(t => !t.kind || t.kind === "mf") ? " over 3 years" : ""} (worst: ${worst(trailing).fund} at ${worst(trailing).cagr3}% vs ${worst(trailing).benchmark} ${worst(trailing).benchmarkCagr3}%).`
          : !perf.length ? "None of your holdings has a return to compare with a benchmark yet."
          : `Every fund is keeping pace with or beating its benchmark over 3 years.`,
        data: { funds: perf, missedGain } },
      { key: "allocation", max: 20, title: "Allocation", severity: sev(allocPenalty), penalty: round(allocPenalty, 1),
        metric: round(equityShare * 100), metricLabel: "equity share",
        fact: allocVerdict === "too_aggressive"
          ? `You are ${round(equityShare * 100)}% in equity, but your goal is ${input.goal.years} year${input.goal.years > 1 ? "s" : ""} away (suggested: up to ${round(recEq * 100)}%).`
          : allocVerdict === "too_conservative"
            ? `You are only ${round(equityShare * 100)}% in equity for a goal ${input.goal.years} years away (suggested: about ${round(recEq * 100)}%).`
            : `Your ${round(equityShare * 100)}% equity mix suits a goal ${input.goal.years} years away.`,
        data: { equity: round(equityShare * 100), debt: round((1 - equityShare) * 100), recommendedEquity: round(recEq * 100), verdict: allocVerdict } },
      { key: "goal", max: 20, title: "Goal gap", severity: sev(goalPenalty), penalty: round(goalPenalty, 1),
        metric: round(Math.min(progress, 9.99) * 100), metricLabel: "of goal reached",
        fact: progress >= 1
          ? `At your current SIP you are on track to reach ${round(progress * 100)}% of your ${input.goal.name.toLowerCase()} goal.`
          : `At your current SIP you reach about ${round(progress * 100)}% of your ${input.goal.name.toLowerCase()} goal; adding about ₹${fmt(extraSip)} a month closes the gap.`,
        data: { goal: input.goal, projected: round(projected), progress: round(progress * 100), shortfall: round(shortfall), extraSipNeeded: extraSip, expectedReturn: round(expRate, 1) } },
    ];
    if (fixed.length) checks.push({ key: "fixedIncome", max: 15, title: "Fixed income", severity: sev(fiPenalty), penalty: round(fiPenalty, 1),
      metric: round(fixedValue ? fiRows.reduce((s, r) => s + r.real * r.value, 0) / fixedValue : 0, 1), metricLabel: "real return after tax & inflation",
      fact: fiIssues.length ? `Of your ${fixed.length} FDs and bonds: ${fiIssues.join("; ")}.`
        : `Your FDs and bonds beat inflation after tax, are well rated and mature in time for your goal.`,
      data: { rows: fiRows, taxSlab: slab, inflation: ref.inflation, dicgcLimit: ref.dicgcLimit, belowInflation: belowInflation.map(r => r.name), lowRated: lowRated.map(r => r.name), uninsured, beyondGoal: beyondGoal.map(r => r.name), referenceAsOf: ref.asOf } });
    if (direct.length) checks.push({ key: "concentration", max: 15, title: "Stocks & IPOs", severity: sev(concPenalty), penalty: round(concPenalty, 1),
      metric: bigOnes.length ? Math.max(...bigOnes.map(b => b.share)) : round(share(direct) * 100), metricLabel: bigOnes.length ? "in a single stock" : "in direct stocks & IPOs",
      fact: concIssues.length ? `${concIssues.join("; ")}.` : `Your direct stocks and IPOs are a sensible slice of the portfolio.`,
      data: { bigOnes, ipoShare: round(ipoShare * 100), ipoLosers, doubled } });

    // ---------------------------------------------------------- Switch ideas
    // NJ is the platform, not the product: an idea is the best real scheme in
    // the same SEBI category from ANY fund house (cfg.marketPicks, built from
    // live AMFI data by js/data.js), acted on with an NJ partner. Without live
    // data we name no scheme: the card says to compare that category with a partner.
    // (The key stays njSuggestions for the UI, server and mock book.)
    const picks = cfg.marketPicks || {};
    const pickFor = cat => { const id = picks[cat]; return id ? fundById(cfg, id) : null; };
    const generic = (kind, replace, cat, reason) => ({ kind, replace, with: null, withName: `Top ${cat} schemes in India`, category: cat,
      fromVal: "", toVal: "Compare", uplift: "Review", metricName: "",
      reason, note: `Compare live returns and costs for every ${cat} scheme in India with an NJ partner, who can help pick one.` });
    const njSuggestions = [];
    perf.forEach(p => {
      if (njSuggestions.some(s => s.replace === p.fund)) return;
      const overlapping = overlapFunds.has(p.fund);
      const costly = (costRows.find(c => c.fund === p.fund) || {}).extraPerYear > 0;
      if (p.verdict !== "trailing" && !overlapping && !costly) return;
      if (p.kind !== "mf" && p.verdict !== "trailing") return;
      const cat = p.kind === "mf" ? p.category : "Flexi Cap";
      const reason = p.verdict === "trailing" ? (p.kind === "mf" ? "trailing benchmark" : "trailing the Nifty 50") : overlapping ? "duplicate holdings" : "high cost";
      const alt = pickFor(cat);
      if (!alt) {
        // No live ranking: name no scheme. Only worth a card when the fund lags or costs too much (overlap is fixed by merging).
        if (p.verdict === "trailing" || costly) njSuggestions.push({ ...generic(p.kind, p.fund, cat, reason), fromVal: `${p.cagr3}%` });
        return;
      }
      if (alt.name === p.fund || alt.cagr3 <= p.cagr3) return;
      njSuggestions.push({ kind: p.kind, replace: p.fund, replaceCagr3: p.cagr3, with: alt.id, withName: alt.name, withAmc: alt.amc, category: cat,
        withCagr3: alt.cagr3, withTer: alt.terKnown === false ? null : alt.ter, upliftPct: round(alt.cagr3 - p.cagr3, 1), asOf: alt.asOf,
        fromVal: `${p.cagr3}%`, toVal: `${alt.cagr3}%`, uplift: `+${round(alt.cagr3 - p.cagr3, 1)}% a year`, metricName: p.kind === "mf" ? "3-year return" : "return a year",
        reason });
    });
    const prod = cfg.njProducts || {};
    fiRows.filter((r, i, all) => !r.nj && all.findIndex(x => x.name === r.name) === i).forEach(r => {
      if (r.real < 0) {
        const arb = pickFor("Arbitrage"), why = `earns ${r.postTax}% after ${slab}% tax, below ${ref.inflation}% inflation; arbitrage funds are taxed as equity`;
        if (arb) njSuggestions.push({ kind: r.kind, replace: r.name, with: arb.id, withName: arb.name, withAmc: arb.amc, category: "Arbitrage", fromVal: `${r.postTax}%`, toVal: `${arb.cagr3}%`,
          withCagr3: arb.cagr3, uplift: "Lower tax", metricName: "after tax vs 3-year return", reason: why, withTer: arb.terKnown === false ? null : arb.ter, asOf: arb.asOf });
        else njSuggestions.push({ ...generic(r.kind, r.name, "Arbitrage", why), fromVal: `${r.postTax}%`, uplift: "Lower tax" });
      } else if ((r.lowRating || r.beyondGoal) && prod.aaaBond) {
        njSuggestions.push({ kind: r.kind, replace: r.name, with: null, withName: prod.aaaBond.name, fromVal: r.rating, toVal: prod.aaaBond.rating,
          uplift: "Safer", metricName: "credit rating", reason: r.lowRating ? `rated ${r.rating}, which carries default risk` : `matures in ${r.maturity} years, after your goal`, note: prod.aaaBond.note });
      }
    });
    uninsured.forEach(u => { if (prod.corpFD) njSuggestions.push({ kind: "fd", replace: `${u.bank} FDs`, with: null, withName: prod.corpFD.name,
      fromVal: `₹${fmt(u.uninsured)} uninsured`, toVal: prod.corpFD.rating, uplift: "Spread risk", metricName: "", reason: `₹${fmt(u.value)} in one bank is above the ₹${fmt(ref.dicgcLimit)} DICGC deposit insurance limit`, note: prod.corpFD.note }); });
    if (holdings.some(h => h.kind === "ipo" && !h.f.nj) && prod.ipo)
      njSuggestions.push({ kind: "ipo", replace: "IPO applications elsewhere", with: null, withName: prod.ipo.name, fromVal: "Other app", toVal: "NJ partner",
        uplift: "One place", metricName: "", reason: prod.ipo.note });
    // ---------------------------------------------------------- Tax scan (informational, not scored)
    const T = cfg.tax || { ltcgRate: 12.5, stcgRate: 20, ltcgExemption: 125000, equityLongYears: 1, goldLongYears: 2, sec80C: 150000 };
    const regime = input.taxRegime === "old" ? "old" : "new";
    const dated = h => h.costKnown !== false && h.yearsKnown !== false; // no cost or no date: the gain or its tax rate is unknown
    const eqTaxed = holdings.filter(h => dated(h) && ((h.kind === "mf" && (h.f.equity >= 0.65 || h.f.category === "Arbitrage")) || h.kind === "stock" || h.kind === "ipo"));
    const gainRows = eqTaxed.map(h => ({ name: h.f.name, kind: h.kind, gain: h.value - h.invested, long: (h.years || 0) >= T.equityLongYears, value: h.value }));
    const ltcg = gainRows.filter(g => g.gain > 0 && g.long).reduce((s, g) => s + g.gain, 0);
    const stcg = gainRows.filter(g => g.gain > 0 && !g.long).reduce((s, g) => s + g.gain, 0);
    const lossRows = gainRows.filter(g => g.gain < 0).map(g => ({ name: g.name, loss: -g.gain }));
    const losses = lossRows.reduce((s, g) => s + g.loss, 0);
    const harvest = Math.min(ltcg, T.ltcgExemption);
    const harvestSave = round(harvest * T.ltcgRate / 100);
    const offStcg = Math.min(losses, stcg), offLtcg = Math.min(losses - offStcg, Math.max(0, ltcg - T.ltcgExemption));
    const lossSave = round(offStcg * T.stcgRate / 100 + offLtcg * T.ltcgRate / 100);
    const used80C = input.used80C != null ? +input.used80C : null;
    const gap80C = regime === "old" ? Math.max(0, T.sec80C - (used80C || 0)) : 0;
    const save80C = round(gap80C * slab / 100);
    const switchRows = njSuggestions.filter(s => s.with && ["mf", "stock", "ipo"].includes(s.kind)).map(s => {
      const h = holdings.find(x => x.f.name === s.replace);
      return h ? { name: s.replace, to: s.withName, gain: h.value - h.invested, long: (h.years || 0) >= T.equityLongYears, uplift: h.value * (s.upliftPct || 0) / 100 } : null;
    }).filter(Boolean);
    const swLong = switchRows.filter(r => r.long && r.gain > 0).reduce((s, r) => s + r.gain, 0);
    const swShort = switchRows.filter(r => !r.long && r.gain > 0).reduce((s, r) => s + r.gain, 0);
    const switchTax = round(Math.max(0, swLong - T.ltcgExemption) * T.ltcgRate / 100 + swShort * T.stcgRate / 100);
    const switchUplift = round(switchRows.reduce((s, r) => s + r.uplift, 0));
    const paybackMonths = switchTax && switchUplift ? Math.max(1, Math.round(switchTax / switchUplift * 12)) : 0;
    const taxSave = harvestSave + lossSave + save80C;
    if (holdings.length) {
      const bits = [
        harvestSave > 0 && `Book about ₹${fmt(harvest)} of long-term gains this year tax-free (₹${fmt(T.ltcgExemption)} limit), saving ₹${fmt(harvestSave)} of future tax`,
        lossSave > 0 && `selling ${lossRows.map(l => l.name).join(", ")} at a loss offsets gains and saves about ₹${fmt(lossSave)}`,
        save80C > 0 && `₹${fmt(gap80C)} of your 80C limit is unused (about ₹${fmt(save80C)} tax under the old regime)`,
        switchRows.length && (switchTax > 0 ? `switching to the suggested schemes costs about ₹${fmt(switchTax)} in tax, earned back in about ${paybackMonths} month${paybackMonths > 1 ? "s" : ""} by the higher return` : `switching to the suggested schemes costs no tax, as the gains fit within the ₹${fmt(T.ltcgExemption)} exemption`),
      ].filter(Boolean);
      checks.push({ key: "tax", max: 0, title: "Tax scan", severity: taxSave >= 25000 ? "medium" : taxSave > 0 ? "low" : "good", penalty: 0,
        metric: taxSave, metricLabel: "tax you could save",
        fact: bits.length ? bits.join("; ").replace(/^./, x => x.toUpperCase()) + "." : "Nothing to harvest this year, and no tax leaks found.",
        data: { regime, slab, ltcg: round(ltcg), stcg: round(stcg), losses: round(losses), lossHoldings: lossRows, harvest: round(harvest), harvestSave, lossSave,
          used80C, gap80C, save80C, switchRows, switchTax, switchUpliftPerYear: switchUplift, paybackMonths, totalSave: taxSave,
          rules: { ltcgRate: T.ltcgRate, stcgRate: T.stcgRate, ltcgExemption: T.ltcgExemption, equityLongYears: T.equityLongYears, sec80C: T.sec80C, asOf: T.asOf, source: T.source } } });
    }

    const njUnderperformers = perf.filter(p => p.nj && p.verdict === "trailing");

    // Top 3 actions, ranked by penalty.
    const actions = checks.filter(c => c.penalty > 0).sort((a, b) => b.penalty - a.penalty).slice(0, 3).map(c => {
      switch (c.key) {
        case "cost": return { key: c.key, title: `Cut ₹${fmt(extraCost)}/yr in excess fees`, detail: "Move high-cost schemes to lower-cost alternatives in the same category." };
        case "overlap": return { key: c.key, title: `Merge ${overlapFunds.size} look-alike funds`, detail: "Hold one fund per style instead of several that own the same stocks." };
        case "performance": return { key: c.key, title: `Replace ${trailing.length} lagging fund${trailing.length > 1 ? "s" : ""}`, detail: `Together they are about ₹${fmt(missedGain)} behind what the benchmark would have earned.` };
        case "allocation": return { key: c.key, title: allocVerdict === "too_aggressive" ? `De-risk toward ${round(recEq * 100)}% equity` : `Raise equity toward ${round(recEq * 100)}%`, detail: "Rebalance so the portfolio matches when you need the money." };
        case "fixedIncome": return { key: c.key, title: belowInflation.length ? `Fix ${belowInflation.length} FD${belowInflation.length > 1 ? "s" : ""} losing to inflation` : lowRated.length ? `Move ${lowRated.length} low-rated FD${lowRated.length > 1 ? "s/bonds" : "/bond"} to AAA` : "Rebalance your FDs and bonds", detail: fiIssues.join("; ") + "." };
        case "concentration": return { key: c.key, title: bigOnes.length ? `Trim ${bigOnes[0].name} below 10%` : "Cut your IPO exposure", detail: concIssues.join("; ") + "." };
        case "goal": return { key: c.key, title: `Add ₹${fmt(extraSip)}/month to your SIP`, detail: `That closes the gap on your ${input.goal.name.toLowerCase()} goal.` };
      }
    });

    return {
      investor: { name: input.name, age: input.age, city: input.city || "", goal: input.goal, sip: input.sip, taxRegime: regime },
      family: input.family || null,
      status, njShare: round(njShare * 100),
      totals: { value: totalValue, invested: totalInvested, gain: totalValue - totalInvested,
                gainPct: totalInvested ? round((totalValue / totalInvested - 1) * 100, 1) : 0, funds: holdings.length },
      mix: Object.entries(KIND_LABEL).map(([k, label]) => {
        const hs = holdings.filter(h => h.kind === k), v = hs.reduce((s, h) => s + h.value, 0);
        return { kind: k, label, value: v, share: totalValue ? round(v / totalValue * 100, 1) : 0, njValue: hs.filter(h => h.f.nj).reduce((s, h) => s + h.value, 0), count: hs.length };
      }).filter(m => m.count),
      mfMix: (() => {
        const group = fn => {
          const m = {};
          mfs.forEach(h => { const k = fn(h.f); (m[k] = m[k] || { label: k, value: 0, count: 0 }); m[k].value += h.value; m[k].count++; });
          return Object.values(m).map(x => ({ ...x, share: mfValue ? round(x.value / mfValue * 100, 1) : 0 })).sort((a, b) => b.value - a.value);
        };
        return { total: mfValue, funds: new Set(mfs.map(h => h.f.id)).size, byClass: group(mfAssetClass), byCategory: group(mfCategory) };
      })(),
      score, grade, checks, actions, njSuggestions, njUnderperformers,
      holdings: holdings.map(h => ({ id: h.f.id, kind: h.kind, ...(h.owner ? { owner: h.owner } : {}), name: h.f.name, amc: h.f.amc, nj: h.f.nj, category: h.f.category, value: h.value, invested: h.invested, ...(h.years ? { years: h.years } : {}), ...(h.costKnown === false ? { costKnown: false } : {}), ...(h.yearsKnown === false ? { yearsKnown: false } : {}), equity: h.f.equity, ...(h.f.rating ? { rating: h.f.rating, rate: h.f.cagr3, maturity: h.f.maturity } : {}) })),
      benchmarks: cfg.benchmarks,
      data: (() => {
        const ds = cfg.dataStatus || { mode: "illustrative", sources: cfg.referenceSources || [] };
        const live = holdings.filter(h => h.f.isLive).map(h => h.f.name);
        const notLive = holdings.filter(h => !h.f.isLive && !h.f.entered).map(h => h.f.name);
        const entered = holdings.filter(h => h.f.entered).map(h => h.f.name);
        return { mode: ds.mode, asOf: ds.asOf || null, benchmarkLive: !!(cfg.benchmarks.equity && cfg.benchmarks.equity.isLive),
          liveFunds: live, illustrativeFunds: notLive, investorEntered: entered, referenceRates: ref, terSource: "category medians and scheme factsheets in config (update monthly)",
          sources: ds.sources || [] };
      })(),
    };
  }


  // ------------------------------------------------------------------ Goal-based investing
  // Rules for one goal: what it costs by then, the SIP that gets there, and an
  // asset mix and fund categories that suit the horizon and risk appetite.
  // Numbers only; the app names real schemes per category from the live AMFI
  // ranking, never NJ's own schemes or the illustrative funds in config.
  const GOAL_INFLATION = { education: 10, retirement: 6, house: 7, car: 5, wedding: 7, emergency: 6, travel: 6, other: 6 };
  // Equity share by horizon (rows) and risk appetite (low, moderate, high).
  function goalEquity(years, risk) {
    const col = { low: 0, moderate: 1, high: 2 }[risk] ?? 1;
    const rows = [[1, [0, 0, 0]], [3, [0, .15, .3]], [5, [.25, .4, .55]], [7, [.4, .6, .7]], [Infinity, [.5, .7, .85]]];
    return rows.find(([y]) => years <= y)[1][col];
  }
  // Monthly SIP rising by stepUp% each year, plus a lump sum, at rate% a year.
  function goalFV(lump, sip, rate, years, stepUp) {
    const m = rate / 100 / 12; let v = 0, s = sip; // money already invested grows by the yearly rate, as in futureValue()
    for (let i = 0; i < Math.round(years * 12); i++) {
      if (i && i % 12 === 0) s *= 1 + stepUp / 100;
      v = (v + s) * (1 + m);
    }
    return lump * Math.pow(1 + rate / 100, Math.round(years * 12) / 12) + v;
  }
  function goalPlan(g, cfg) {
    const years = clamp(Math.round(+g.years || 1), 1, 40), risk = ["low", "moderate", "high"].includes(g.risk) ? g.risk : "moderate";
    const type = g.type || "other", stepUp = clamp(+g.stepUp || 0, 0, 25), saved = Math.max(0, +g.saved || 0), sip = Math.max(0, +g.sip || 0);
    const cost = Math.max(0, +g.cost || 0);
    const inflation = g.inflation == null || g.inflation === "" ? GOAL_INFLATION[type] ?? 6 : clamp(+g.inflation, 0, 15);
    const target = cost * Math.pow(1 + inflation / 100, years);
    const eq = type === "emergency" ? 0 : goalEquity(years, risk);
    const er = cfg.expectedReturn || { equity: 12, debt: 7 };
    const rate = eq * er.equity + (1 - eq) * er.debt;
    const savedFV = saved * Math.pow(1 + rate / 100, years);
    const perRupee = goalFV(0, 1, rate, years, stepUp);
    const needSip = Math.max(0, Math.ceil((target - savedFV) / perRupee / 100) * 100);
    const projected = goalFV(saved, sip, rate, years, stepUp);
    const progress = target ? projected / target : 1;
    let yearsNeeded = null;
    if (progress < 1 && sip > 0) {
      for (let y = years + 1; y <= 40; y++) {
        const t = cost * Math.pow(1 + inflation / 100, y);
        if (goalFV(saved, sip, rate, y, stepUp) >= t) { yearsNeeded = y; break; }
      }
    }
    // Fund categories: the debt part by horizon, the equity part by horizon and risk.
    const debt = years <= 1 || type === "emergency" ? [["Liquid", 1]] : years <= 3 ? [["Arbitrage", .5], ["Corporate Bond", .5]] : [["Corporate Bond", 1]];
    const equity = years <= 5 ? [["Index", .5], ["Large Cap", .5]]
      : years <= 7 ? [["Index", .35], ["Large Cap", .3], ["Flexi Cap", .35]]
      : risk === "low" ? [["Index", .4], ["Large Cap", .3], ["Flexi Cap", .3]]
      : risk === "high" ? [["Index", .2], ["Flexi Cap", .35], ["Mid Cap", .3], ["Small Cap", .15]]
      : [["Index", .3], ["Flexi Cap", .4], ["Mid Cap", .3]];
    const why = {
      "Liquid": "Money you need within a year: steady, can be withdrawn in a day.",
      "Arbitrage": "Low-risk returns for 1 to 3 years, taxed like equity.",
      "Corporate Bond": "The stable part of the plan: high-quality bonds that cushion market falls.",
      "Index": "Low-cost core that tracks the Nifty 50.",
      "Large Cap": "India's 100 biggest companies: steadier growth.",
      "Flexi Cap": "The manager can move between large, mid and small companies.",
      "Mid Cap": "Faster growth for long goals, with bigger swings.",
      "Small Cap": "The highest growth and the biggest falls; only for a small slice.",
    };
    const plan = sip || needSip;
    const mix = [...equity.map(([c, w]) => [c, w * eq, "equity"]), ...debt.map(([c, w]) => [c, w * (1 - eq), "debt"])]
      .filter(([, w]) => w > 0.001)
      .map(([category, w, asset]) => ({ category, asset, weight: round(w * 100), sip: Math.round(plan * w / 100) * 100, why: why[category] }));
    return {
      type, years, risk, inflation, stepUp, saved, sip, cost,
      target: round(target), expectedReturn: round(rate, 1), equity: round(eq * 100), debt: round((1 - eq) * 100),
      needSip, projected: round(projected), progress: round(progress * 100), shortfall: round(Math.max(0, target - projected)),
      onTrack: progress >= 1, yearsNeeded, extraSip: Math.max(0, needSip - sip), mix,
      rankPeriod: years > 5 ? 5 : 3,
    };
  }

  // ---------------------------------------------------------- Family needs
  // Each need (goal) gets its target from its own inputs, the part of the
  // scanned portfolio and monthly SIP the investor maps to it, and from those
  // the projected value, the gap and the extra SIP or lump sum that closes it.
  // Pure arithmetic: the AI never makes these numbers.
  const NEED_TYPES = ["retirement", "wealth", "house", "education", "wedding", "car", "other", "emergency", "life"];
  const NEED_INFLATION = { retirement: 6, wealth: 6, house: 7, education: 10, wedding: 7, car: 5, other: 6, emergency: 6, life: 6 };
  function ym(d) { const m = /^(\d{4})-(\d{2})/.exec(d || ""); return m ? +m[1] * 12 + (+m[2] - 1) : null; }
  function needReturn(years, cfg) {
    const er = (cfg && cfg.expectedReturn) || { equity: 12, debt: 7 }, eq = goalEquity(Math.max(1, years), "moderate");
    return round(eq * er.equity + (1 - eq) * er.debt, 1);
  }
  function needPlan(n, mapped, cfg, today) {
    const type = NEED_TYPES.includes(n.type) ? n.type : "other";
    const now = ym(today) ?? (() => { const d = new Date(); return d.getFullYear() * 12 + d.getMonth(); })();
    const current = Math.max(0, +(mapped && mapped.value) || 0), sip = Math.max(0, +(mapped && mapped.sip) || 0);
    const inflation = n.inflation == null || n.inflation === "" ? NEED_INFLATION[type] : clamp(+n.inflation, 0, 15);
    const out = { type, current, sip, inflation, matured: false };
    if (type === "life") {
      // Life cover: what the family would need, less the cover and savings already there.
      const need = Math.max(0, +n.monthlyExp || 0) * 12 * clamp(+n.coverYears || 15, 1, 40) + Math.max(0, +n.liabilities || 0) + Math.max(0, +n.goalsAmt || 0);
      const existing = Math.max(0, +n.existing || 0), gap = Math.max(0, need - existing - current);
      return { ...out, target: round(need), existing, coverGap: round(gap), funded: need ? round(Math.min(100, (existing + current) / need * 100)) : 100,
        status: gap > 0 ? "cover" : "ontrack", years: 0, months: 0, projected: round(existing + current), gap: round(gap), extraSip: 0, lumpsum: 0 };
    }
    if (type === "emergency") {
      // Kept liquid: no growth assumed. Build any gap within 12 months.
      const target = Math.max(0, +n.monthlyExp || 0) * clamp(+n.months || 6, 1, 36), gap = Math.max(0, target - current);
      return { ...out, target: round(target), years: 0, months: 12, expectedReturn: 0, projected: round(current), gap: round(gap),
        funded: target ? round(Math.min(100, current / target * 100)) : 100, projectedPct: target ? round(Math.min(100, current / target * 100)) : 100,
        extraSip: Math.ceil(gap / 12 / 100) * 100, lumpsum: Math.ceil(gap / 100) * 100,
        status: gap <= 0 ? "ontrack" : !current && !sip ? "improve" : "required" };
    }
    let months, target;
    if (type === "retirement") {
      const age = clamp(+n.age || 35, 18, 80), retireAge = clamp(+n.retireAge || 60, age, 85), lifeExp = clamp(+n.lifeExp || 85, retireAge + 1, 110);
      months = (retireAge - age) * 12;
      const years = months / 12;
      // Yearly spending at retirement, paid for (lifeExp - retireAge) years from a kitty earning kittyRet%.
      const spend = Math.max(0, +n.monthlyExp || 0) * 12 * Math.pow(1 + inflation / 100, years);
      const k = (n.kittyRet == null || n.kittyRet === "" ? 7 : clamp(+n.kittyRet, 0, 15)) / 100, yrs = lifeExp - retireAge;
      const r = (1 + k) / (1 + inflation / 100) - 1;
      target = Math.abs(r) < 1e-6 ? spend * yrs : spend * (1 - Math.pow(1 + r, -yrs)) / r * (1 + r);
      Object.assign(out, { age, retireAge, lifeExp, kittyRet: round(k * 100, 1) });
    } else {
      months = ym(n.date) == null ? 120 : ym(n.date) - now;
      target = Math.max(0, +n.cost || 0) * Math.pow(1 + inflation / 100, Math.max(0, months) / 12);
    }
    if (+n.ownTarget > 0) target = +n.ownTarget;
    const years = Math.max(0, months) / 12;
    if (months <= 0) {
      return { ...out, target: round(target), years: 0, months: 0, matured: true, projected: round(current), gap: 0, extraSip: 0, lumpsum: 0,
        funded: target ? round(Math.min(100, current / target * 100)) : 100, projectedPct: target ? round(Math.min(100, current / target * 100)) : 100, status: "matured" };
    }
    const rate = n.ret == null || n.ret === "" ? needReturn(years, cfg) : clamp(+n.ret, 0, 20);
    const projected = goalFV(current, sip, rate, years, 0);
    const gap = Math.max(0, target - projected);
    const perRupee = goalFV(0, 1, rate, years, 0);
    const pct = v => target ? round(Math.min(100, v / target * 100)) : 100;
    return { ...out, target: round(target), years: round(years, 1), months, expectedReturn: rate, projected: round(projected), gap: round(gap),
      funded: pct(current), projectedPct: pct(projected),
      extraSip: gap ? Math.ceil(gap / perRupee / 100) * 100 : 0, lumpsum: gap ? Math.ceil(gap / Math.pow(1 + rate / 100, years) / 100) * 100 : 0,
      status: gap <= 0 ? "ontrack" : (!current && !sip) || projected < target * 0.25 ? "improve" : "required" };
  }
  // The scanned holdings as rows the investor can map to needs (key = index in input.holdings).
  // stored: the scan's own holdings. A saved scan can hold a fund that is not loaded
  // in this visit; it is listed from there instead of going missing.
  function holdingRows(input, cfg, stored = []) {
    cfg = cfg || root.XRAY_CONFIG;
    return (input.holdings || []).map((h, key) => {
      const x = normalise(h, cfg), s = !x && stored.find(r => r.id === h.fund);
      if (s && h.value > 0) return { key, name: s.name, category: s.category || "", owner: h.owner || "", value: +h.value };
      return x && x.value > 0 ? { key, name: x.f.name, category: x.f.category || x.f.assetClass || "", owner: h.owner || "", value: x.value } : null;
    }).filter(Boolean);
  }
  // Totals for the summary banner. plans: [{ plan, mappedValue }]
  function needsSummary(plans, total) {
    const mapped = plans.reduce((s, p) => s + (p.mappedValue || 0), 0);
    const live = plans.map(p => p.plan).filter(p => p.type !== "life" && !p.matured);
    return { total: round(total), mapped: round(mapped), unmapped: round(Math.max(0, total - mapped)),
      mappedPct: total ? round(mapped / total * 100) : 0,
      extraSip: live.reduce((s, p) => s + p.extraSip, 0), lumpsum: live.reduce((s, p) => s + p.lumpsum, 0) };
  }

  function worst(list) { return list.slice().sort((a, b) => a.gap - b.gap)[0]; }

  function fmt(n) {
    n = Math.round(n);
    if (Math.abs(n) >= 1e7) return (n / 1e7).toFixed(2).replace(/\.?0+$/, "") + " Cr";
    if (Math.abs(n) >= 1e5) return (n / 1e5).toFixed(2).replace(/\.?0+$/, "") + " L";
    return n.toLocaleString("en-IN");
  }

  const api = { analyse, fmt, futureValue, recommendedEquity, goalPlan, GOAL_INFLATION, mfAssetClass, mfCategory,
    needPlan, needReturn, holdingRows, needsSummary, NEED_TYPES, NEED_INFLATION };
  root.XRayEngine = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
