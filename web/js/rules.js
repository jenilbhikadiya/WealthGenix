/* ==========================================================================
   NJ WealthGenix — rulebook evaluator
   Runs every rule in js/rulebook.js against a scan analysis and returns
   the rules that fired, each with a finished plain-language finding.
   Deterministic, no DOM access, so it also runs in Node. The Java backend
   has a line-for-line port (backend/.../engine/Rulebook.java), kept in step
   by backend/scripts/sync-from-web.mjs parity fixtures.

   The model never computes these. It receives `analysis.rules` and
   only explains them.
   ========================================================================== */
(function (root) {
  "use strict";

  const round = (n, d = 0) => { const p = Math.pow(10, d); return Math.round(n * p) / p; };
  const SEV_ORDER = { high: 0, medium: 1, low: 2, info: 3, good: 4 };
  const EQUITY_MF = 0.65; // SEBI: equity-oriented if 65%+ in equity

  // ------------------------------------------------------------------------
  // Facts the rules can test. Everything comes from the analysis (and the
  // fund list in config for expense ratios, 1/5-year returns and holdings).
  // ------------------------------------------------------------------------
  function context(a, cfg) {
    cfg = cfg || root.XRAY_CONFIG || {};
    const C = {};
    (a.checks || []).forEach(c => { C[c.key] = c; });
    const V = (a.totals && a.totals.value) || 0;
    const pct = v => (V ? round(v / V * 100, 1) : 0);
    const H = a.holdings || [];
    const sum = list => list.reduce((s, h) => s + (h.value || 0), 0);
    const fundCfg = id => (cfg.funds || []).find(f => f.id === id) || {};
    const perf = C.performance ? C.performance.data.funds : [];
    const costRows = C.cost ? C.cost.data.rows : [];
    const mfH = H.filter(h => h.kind === "mf");
    const catPct = cats => pct(sum(mfH.filter(h => cats.includes(h.category))));
    const catCount = cats => new Set(mfH.filter(h => cats.includes(h.category)).map(h => h.id)).size;

    // ---- per mutual fund
    const funds = mfH.map(h => {
      const f = fundCfg(h.id), p = perf.find(x => x.id === h.id) || {}, c = costRows.find(x => x.fund === h.name) || {};
      const ter = f.ter != null ? f.ter : c.ter;
      const median = c.median != null ? c.median : (cfg.categoryTER || {})[h.category];
      return {
        name: h.name, category: h.category, amc: h.amc || "", nj: !!h.nj, value: h.value, sharePct: pct(h.value),
        ter: ter != null ? ter : null, median: median != null ? median : null,
        terExcess: ter != null && median != null ? round(ter - median, 2) : null,
        cagr1: f.cagr1 != null ? f.cagr1 : null, cagr3: p.cagr3 != null ? p.cagr3 : (f.cagr3 != null && !f.noRecord ? f.cagr3 : null), cagr5: f.cagr5 != null ? f.cagr5 : null,
        gap: p.gap != null ? p.gap : null, lag: p.gap != null ? round(-p.gap, 1) : null, verdict: p.verdict || "", benchmark: p.benchmark || "", benchmarkCagr3: p.benchmarkCagr3 != null ? p.benchmarkCagr3 : null,
        risk: f.risk || "", equity: h.equity != null ? h.equity : (f.equity || 0),
        regular: /\bregular\b/i.test(h.name), idcw: /\b(idcw|dividend)\b/i.test(h.name),
        gainPct: h.invested ? round((h.value / h.invested - 1) * 100, 1) : 0,
        feeShare: ter != null && p.cagr3 != null && p.cagr3 + ter > 0 ? round(ter / (p.cagr3 + ter) * 100) : null,
        terKnown: f.terKnown !== false, hasTop: !!(f.top && f.top.length), stale: !!p.stale,
      };
    });

    // ---- overlap pairs (the engine lists pairs with 50%+ shared top holdings)
    const pairs = (C.overlap ? C.overlap.data.pairs : []).map(p => ({ a: p.a, b: p.b, pct: p.pct, common: (p.common || []).slice(0, 3).join(", ") }));

    // ---- look-through: the same stock inside several of your funds
    const seenFund = new Set(), stockFunds = new Map();
    mfH.forEach(h => {
      if (seenFund.has(h.id)) return;
      seenFund.add(h.id);
      (fundCfg(h.id).top || []).forEach(s => { if (!stockFunds.has(s)) stockFunds.set(s, []); stockFunds.get(s).push(h.name); });
    });
    const lookthrough = [...stockFunds.entries()].filter(([, fs]) => fs.length >= 2)
      .map(([name, fs]) => ({ name, funds: fs.length, fundNames: fs.slice(0, 3).join(", ") + (fs.length > 3 ? " and others" : "") }))
      .sort((x, y) => y.funds - x.funds);

    // ---- stocks, IPOs, gold
    const doubled = C.concentration ? C.concentration.data.doubled : [];
    const stocks = H.filter(h => h.kind === "stock").map(h => {
      const d = doubled.find(x => x.name === h.name);
      return { name: h.name, value: h.value, sharePct: pct(h.value), gainPct: h.invested ? round((h.value / h.invested - 1) * 100, 1) : 0,
        lossPct: h.invested && h.value < h.invested ? round((1 - h.value / h.invested) * 100, 1) : 0,
        inFunds: d ? d.funds.length : 0, funds: d ? d.funds.join(", ") : "" };
    });
    const ipos = H.filter(h => h.kind === "ipo").map(h => ({ name: h.name, value: h.value, sharePct: pct(h.value),
      gainPct: h.invested ? round((h.value / h.invested - 1) * 100, 1) : 0, lossPct: h.invested && h.value < h.invested ? round((1 - h.value / h.invested) * 100, 1) : 0 }));
    const gold = H.filter(h => h.kind === "gold").map(h => ({ name: h.name, value: h.value, sharePct: pct(h.value), physical: /physical|jewel|coin|bar\b/i.test(h.name) }));

    // ---- FDs and bonds
    const fiData = C.fixedIncome ? C.fixedIncome.data : null;
    const fixed = (fiData ? fiData.rows : []).map(r => ({ name: r.name, kind: r.kind, value: r.value, sharePct: pct(r.value), rate: r.rate, postTax: r.postTax, real: r.real,
      rating: r.rating, maturity: r.maturity, lowRating: !!r.lowRating, beyondGoal: !!r.beyondGoal, corporate: r.kind === "fd" && r.rating !== "Bank", bank: r.kind === "fd" && r.rating === "Bank" }));
    const banks = (fiData ? fiData.uninsured : []).map(u => ({ bank: u.bank, value: u.value, uninsured: u.uninsured }));

    // ---- groupings
    const group = key => {
      const m = new Map();
      mfH.forEach(h => {
        const k = h[key] || "Unknown";
        if (!m.has(k)) m.set(k, { name: k, ids: new Set(), value: 0 });
        const g = m.get(k); g.ids.add(h.id); g.value += h.value;
      });
      return [...m.values()].map(g => ({ name: g.name, count: g.ids.size, value: g.value, sharePct: pct(g.value) })).sort((x, y) => y.sharePct - x.sharePct);
    };
    const amcs = group("amc"), categories = group("category");
    const mfValue = sum(mfH);
    const amcsOfMf = amcs.map(g => ({ ...g, ofFundsPct: mfValue ? round(g.value / mfValue * 100, 1) : 0 }));

    const members = (a.family || []).map(m => ({ name: m.name, relation: m.relation, score: m.score, status: m.status, njShare: m.njShare }));
    const byValue = H.slice().sort((x, y) => y.value - x.value);
    const topH = byValue[0] || null;
    const al = C.allocation ? C.allocation.data : { equity: 0, debt: 0, recommendedEquity: 0 };
    const g = C.goal ? C.goal.data : { progress: 0, extraSipNeeded: 0, shortfall: 0, expectedReturn: 0 };
    const tx = C.tax ? C.tax.data : {};
    const cd = C.cost ? C.cost.data : { weightedTER: 0, extraPerYear: 0, extraOver10y: 0 };
    const trailing = perf.filter(p => p.verdict === "trailing");
    const mixPct = k => { const m = (a.mix || []).find(x => x.kind === k); return m ? m.share : 0; };
    const inv = a.investor || {}, goal = inv.goal || {};
    const ref = (a.data && a.data.referenceRates) || cfg.referenceRates || {};
    const equityFunds = funds.filter(f => f.equity >= EQUITY_MF);
    const liquid = catPct(["Liquid", "Overnight"]), arbitrage = catPct(["Arbitrage"]);
    const bankFdPct = pct(sum(fixed.filter(r => r.bank)));
    const fiReal = fixed.length ? round(fixed.reduce((s, r) => s + r.real * r.value, 0) / Math.max(1, sum(fixed)), 2) : null;
    const scores = members.map(m => m.score);

    const P = {
      value: V, invested: (a.totals && a.totals.invested) || 0, gainPct: (a.totals && a.totals.gainPct) || 0,
      holdingsCount: H.length, mfCount: new Set(mfH.map(h => h.id)).size, equityFundCount: new Set(equityFunds.map(f => f.name)).size,
      age: inv.age != null && inv.age !== "" ? +inv.age : null, goalYears: goal.years != null ? +goal.years : null, goalAmount: goal.amount || 0, goalName: (goal.name || "goal").toLowerCase(),
      sip: +inv.sip || 0, score: a.score, njShare: a.njShare || 0, status: a.status || "", taxRegime: inv.taxRegime || tx.regime || "new",
      equityPct: al.equity, debtPct: al.debt, recEquityPct: al.recommendedEquity, allocGapPct: round(al.equity - al.recommendedEquity, 1),
      ageEquityGap: inv.age ? round(al.equity - (100 - inv.age), 1) : null,
      goalProgress: g.progress, extraSip: g.extraSipNeeded, shortfall: g.shortfall, expectedReturn: g.expectedReturn,
      weightedTER: cd.weightedTER, extraCostYear: cd.extraPerYear, extraCost10y: cd.extraOver10y,
      maxOverlap: pairs.length ? pairs[0].pct : 0, overlapPairs: pairs.length, overlapFunds: new Set(pairs.flatMap(p => [p.a, p.b])).size,
      perfCount: perf.length, trailingCount: trailing.length, trailingPct: pct(sum(trailing)), missedGain: C.performance ? C.performance.data.missedGain : 0,
      mfPct: mixPct("mf"), stockPct: mixPct("stock"), ipoPct: mixPct("ipo"), bondPct: mixPct("bond"), fdPct: mixPct("fd"), goldPct: mixPct("gold"),
      fixedIncomePct: round(mixPct("fd") + mixPct("bond"), 1), directEquityPct: round(mixPct("stock") + mixPct("ipo"), 1),
      largeCapCount: catCount(["Large Cap"]), largeCapPct: catPct(["Large Cap"]), midCapPct: catPct(["Mid Cap"]), smallCapPct: catPct(["Small Cap"]),
      smallMidPct: catPct(["Small Cap", "Mid Cap"]), flexiCapPct: catPct(["Flexi Cap"]), valuePct: catPct(["Value"]),
      thematicPct: catPct(["Thematic"]), thematicCount: catCount(["Thematic"]), indexPct: catPct(["Index"]), indexCount: catCount(["Index"]),
      elssPct: catPct(["ELSS"]), elssCount: catCount(["ELSS"]), hybridPct: catPct(["Balanced Advantage"]),
      debtFundPct: pct(sum(mfH.filter(h => (fundCfg(h.id).type || "") === "debt" && h.category !== "Arbitrage"))),
      liquidPct: liquid, arbitragePct: arbitrage, liquidBufferPct: round(liquid + arbitrage + bankFdPct, 1), bankFdPct,
      maxCategoryCount: categories.length ? Math.max(...categories.map(c => c.count)) : 0,
      amcCount: amcs.length, maxAmcPct: amcsOfMf.length ? amcsOfMf[0].ofFundsPct : 0, maxAmcName: amcsOfMf.length ? amcsOfMf[0].name : "",
      maxHoldingPct: topH ? pct(topH.value) : 0, maxHoldingName: topH ? topH.name : "",
      veryHighRiskPct: pct(sum(mfH.filter(h => fundCfg(h.id).risk === "Very High")) + sum(H.filter(h => h.kind === "stock" || h.kind === "ipo"))),
      lossCount: H.filter(h => h.value < h.invested).length,
      regularCount: funds.filter(f => f.regular).length, idcwCount: funds.filter(f => f.idcw).length,
      stockCount: stocks.length, ipoCount: ipos.length, ipoLoserCount: ipos.filter(i => i.lossPct > 0).length, doubledCount: doubled.length,
      fixedCount: fixed.length, corpFdCount: fixed.filter(r => r.corporate).length, lowRatedCount: fixed.filter(r => r.lowRating).length, fiRealAvg: fiReal,
      lookthroughMax: lookthrough.length ? lookthrough[0].funds : 0, lookthroughName: lookthrough.length ? lookthrough[0].name : "",
      harvest: tx.harvest || 0, harvestSave: tx.harvestSave || 0, lossSave: tx.lossSave || 0, gap80C: tx.gap80C || 0, save80C: tx.save80C || 0,
      switchTax: tx.switchTax || 0, paybackMonths: tx.paybackMonths || 0, ltcg: tx.ltcg || 0, stcg: tx.stcg || 0, taxSave: tx.totalSave || 0,
      taxSlab: tx.slab != null ? tx.slab : (ref.taxSlab || 30), inflation: ref.inflation || 0,
      njUnderperformerCount: (a.njUnderperformers || []).length,
      illustrative: !a.data || a.data.mode !== "live", staleCount: perf.filter(p => p.stale).length,
      familyCount: members.length, familyMinScore: scores.length ? Math.min(...scores) : 0, familyMaxScore: scores.length ? Math.max(...scores) : 0,
      familySpread: scores.length ? Math.max(...scores) - Math.min(...scores) : 0,
    };
    return { P, lists: { funds, pairs, lookthrough, stocks, ipos, gold, fixed, banks, amcs: amcsOfMf, categories, members } };
  }

  // ------------------------------------------------------------------------
  // Conditions: [field, op, value]. value "@field" compares two fields.
  // A missing field (null) never matches, so a rule only fires on real data.
  // ------------------------------------------------------------------------
  function test(ctx, cond) {
    const [field, op, raw] = cond;
    const x = ctx[field];
    const y = typeof raw === "string" && raw[0] === "@" ? ctx[raw.slice(1)] : raw;
    if (x === undefined || x === null || y === undefined || y === null) return false;
    switch (op) {
      case ">": return x > y;
      case ">=": return x >= y;
      case "<": return x < y;
      case "<=": return x <= y;
      case "==": return x === y;
      case "!=": return x !== y;
      case "in": return Array.isArray(y) && y.includes(x);
      case "notin": return Array.isArray(y) && !y.includes(x);
      default: return false;
    }
  }

  function render(tpl, ctx) {
    return String(tpl || "").replace(/\{(\w+)(?:\|(\w+))?\}/g, (m, k, f) => {
      const v = ctx[k];
      if (v === undefined || v === null) return m;
      if (f === "inr") return fmt(v);
      return String(v);
    });
  }

  function fmt(n) {
    if (root.XRayEngine) return root.XRayEngine.fmt(n);
    n = Math.round(n);
    if (Math.abs(n) >= 1e7) return (n / 1e7).toFixed(2).replace(/\.?0+$/, "") + " Cr";
    if (Math.abs(n) >= 1e5) return (n / 1e5).toFixed(2).replace(/\.?0+$/, "") + " L";
    return n.toLocaleString("en-IN");
  }

  const MAX_MATCHES = 3;
  const TEXT = ["title", "finding", "meaning", "action"];

  // The values a rule's sentences use, kept with the result so localise() can
  // write the same sentences in another language (also for a saved scan).
  function pick(r, ctx, goalName) {
    const v = {};
    TEXT.forEach(k => String(r[k] || "").replace(/\{(\w+)/g, (m, f) => { if (ctx[f] != null) v[f] = f === "goalName" ? goalName : ctx[f]; }));
    return v;
  }

  // Returns { version, total, triggered[], counts }. triggered is sorted by
  // severity (high first), then by rulebook order.
  function evaluate(a, cfg, book) {
    book = book || root.XRAY_RULEBOOK;
    if (!book || !a || !a.checks) return { version: book ? book.version : null, total: 0, triggered: [], counts: {} };
    const { P, lists } = context(a, cfg);
    const goalName = ((a.investor || {}).goal || {}).name || "goal";
    const out = [];
    book.rules.forEach((r, i) => {
      const scope = r.scope && r.scope !== "portfolio" ? lists[r.scope] || [] : [null];
      const hits = [];
      for (const item of scope) {
        const ctx = item ? Object.assign({}, P, item) : P;
        if ((r.when || []).every(c => test(ctx, c))) hits.push(ctx);
      }
      if (!hits.length) return;
      out.push({
        id: r.id, category: r.category, check: r.check, severity: r.severity, title: r.title,
        finding: hits.slice(0, MAX_MATCHES).map(c => render(r.finding, c)).join(" ") + (hits.length > MAX_MATCHES ? ` (+${hits.length - MAX_MATCHES} more)` : ""),
        meaning: render(r.meaning, hits[0]), action: render(r.action, hits[0]), matches: hits.length, order: i,
        vars: hits.slice(0, MAX_MATCHES).map(c => pick(r, c, goalName)),
      });
    });
    out.sort((x, y) => (SEV_ORDER[x.severity] - SEV_ORDER[y.severity]) || (x.order - y.order));
    out.forEach(x => { delete x.order; });
    const counts = { high: 0, medium: 0, low: 0, info: 0, good: 0 };
    out.forEach(x => { counts[x.severity]++; });
    return { version: book.version, total: book.rules.length, triggered: out, counts };
  }

  // A rule that fired, in Hindi or Gujarati: { title, finding, meaning, action }.
  // `t` translates the few values that are words of ours (a category, a rating).
  // English, or a scan saved before the values were kept, returns the English.
  const WORDS = { category: 1, rating: 1, goalName: 1 };
  function localise(x, lang, t) {
    const tr = ((root.XRAY_RULEBOOK_I18N || {})[lang] || {})[x.id];
    const en = { title: x.title, finding: x.finding, meaning: x.meaning, action: x.action };
    if (!tr || (!x.vars && TEXT.some((k, i) => tr[i].includes("{")))) return en;
    const list = x.vars && x.vars.length ? x.vars : [{}];
    const word = (k, v) => WORDS[k] || (k === "name" && (x.id === "OVL-07" || x.id === "OVL-08")) ? t(v)
      : k === "fundNames" ? String(v).replace(/ and others$/, lang === "hi" ? " और अन्य" : " અને અન્ય") : v;
    const vals = list.map(v => Object.fromEntries(Object.entries(v).map(([k, y]) => [k, word(k, y)])));
    const more = (x.matches || 1) - list.length;
    return {
      title: render(tr[0], vals[0]),
      finding: vals.map(v => render(tr[1], v)).join(" ") + (more > 0 ? (lang === "hi" ? ` (+${more} और)` : ` (+${more} વધુ)`) : ""),
      meaning: render(tr[2], vals[0]), action: render(tr[3], vals[0]),
    };
  }

  // The slice sent to the model: the most important issues and a few
  // strengths, without the long "meaning" text beyond the top few.
  function forModel(rules, maxIssues = 12, maxGood = 3) {
    if (!rules || !rules.triggered) return rules;
    const issues = rules.triggered.filter(r => r.severity !== "good" && r.severity !== "info").slice(0, maxIssues);
    const good = rules.triggered.filter(r => r.severity === "good").slice(0, maxGood);
    const slim = (r, i) => ({ id: r.id, check: r.check, severity: r.severity, title: r.title, finding: r.finding, ...(i < 6 ? { meaning: r.meaning } : {}), action: r.action });
    return { total: rules.total, counts: rules.counts, issues: issues.map(slim), strengths: good.map(r => ({ id: r.id, check: r.check, finding: r.finding })) };
  }

  const api = { evaluate, context, forModel, localise, render, test };
  root.XRayRules = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
