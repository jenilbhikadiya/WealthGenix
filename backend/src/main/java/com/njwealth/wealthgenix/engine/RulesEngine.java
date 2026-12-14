package com.njwealth.wealthgenix.engine;

import java.util.*;
import java.util.function.Predicate;
import java.util.stream.Collectors;

import static com.njwealth.wealthgenix.engine.Js.*;

/**
 * NJ WealthGenix rules engine: a line-by-line Java port of web/js/engine.js.
 *
 * Deterministic maths only. The AI layer explains these numbers; it never
 * invents them. Input and output use the same JSON shape as the web engine,
 * so the mobile app and the website render identical reports. Parity is
 * checked by EngineParityTest against fixtures produced by the web engine.
 */
public final class RulesEngine {

    private static final Map<String, String> KIND_LABEL = new LinkedHashMap<>();
    static {
        KIND_LABEL.put("mf", "Mutual funds");
        KIND_LABEL.put("stock", "Stocks");
        KIND_LABEL.put("ipo", "IPOs");
        KIND_LABEL.put("bond", "Bonds");
        KIND_LABEL.put("fd", "Fixed deposits");
        KIND_LABEL.put("gold", "Gold");
    }
    private static final Set<String> LOW_RATINGS = Set.of("A", "BBB", "Below BBB", "Unrated");

    /** An instrument: a fund from config, or a stock / IPO / bond / FD / gold entered by the investor. */
    static final class F {
        String id, name, amc = "", category, type, risk = "", assetClass, asOf, rating;
        boolean nj, isLive, stale, entered, noCost;
        double equity, ter, cagr3, maturity;
        Object cagr5;
        List<String> top = new ArrayList<>();
    }

    /** One normalised holding. */
    static final class H {
        Map<String, Object> raw;
        String kind, name, issuer, owner;
        double value, invested;
        Object years; // raw value: JS treats 0 / missing as "use the default"
        F f;
        double years(double dflt) { return or(years, dflt); }
    }

    public static double recommendedEquity(double years) {
        if (years <= 2) return 0.2;
        if (years <= 3) return 0.35;
        if (years <= 5) return 0.55;
        if (years <= 7) return 0.7;
        return 0.8;
    }

    /** Future value of a lump sum plus a monthly SIP. */
    public static double futureValue(double corpus, double monthlySip, double annualRate, double years) {
        double r = annualRate / 100, m = r / 12, n = years * 12;
        double lump = corpus * Math.pow(1 + r, years);
        double sip = m == 0 ? monthlySip * n : monthlySip * ((Math.pow(1 + m, n) - 1) / m) * (1 + m);
        return lump + sip;
    }

    static double cagr(double invested, double value, double years) {
        if (invested == 0 || years == 0 || Double.isNaN(invested) || Double.isNaN(years)) return 0;
        return (Math.pow(value / invested, 1 / years) - 1) * 100;
    }

    private static Map<String, Object> fundById(Map<String, Object> cfg, Object id) {
        if (id == null) return null;
        for (Object o : arr(cfg.get("funds"))) {
            Map<String, Object> f = map(o);
            if (f != null && id.equals(f.get("id"))) return f;
        }
        return null;
    }

    @SuppressWarnings("unchecked")
    private static F fromConfig(Map<String, Object> c) {
        F f = new F();
        f.id = s(c.get("id"));
        f.name = s(c.get("name"));
        f.amc = c.get("amc") == null ? "" : s(c.get("amc"));
        f.nj = truthy(c.get("nj"));
        f.category = s(c.get("category"));
        f.type = s(c.get("type"));
        f.equity = d(c.get("equity"), 0);
        f.ter = d(c.get("ter"), 0);
        f.cagr3 = d(c.get("cagr3"), 0);
        f.cagr5 = c.get("cagr5");
        f.risk = c.get("risk") == null ? "" : s(c.get("risk"));
        f.top = new ArrayList<>((List<String>) (List<?>) arr(c.get("top")));
        f.isLive = truthy(c.get("isLive"));
        f.asOf = s(c.get("asOf"));
        f.stale = truthy(c.get("stale"));
        return f;
    }

    // Turn any holding (mutual fund, stock, IPO, bond, FD, gold) into one shape.
    private static H normalise(Map<String, Object> h, Map<String, Object> cfg) {
        String kind = h.get("kind") == null ? "mf" : s(h.get("kind"));
        H x = new H();
        x.raw = h;
        x.kind = kind;
        x.name = s(h.get("name"));
        x.issuer = s(h.get("issuer"));
        x.owner = s(h.get("owner"));
        x.value = d(h.get("value"), 0);
        x.invested = d(h.get("invested"), 0);
        x.years = h.get("years");
        boolean viaNJ = truthy(h.get("viaNJ"));
        if (kind.equals("mf")) {
            Map<String, Object> c = fundById(cfg, h.get("fund"));
            if (c == null) return null;
            x.f = fromConfig(c);
            x.f.nj = x.f.nj || viaNJ;
            x.f.assetClass = KIND_LABEL.get("mf");
            return x;
        }
        double yrs = or(h.get("years"), 1);
        double own = yrs >= 1 ? cagr(x.invested, x.value, yrs) : (x.value / x.invested - 1) * 100;
        F f = new F();
        String label = KIND_LABEL.getOrDefault(kind, kind);
        f.id = kind + ":" + x.name;
        f.name = truthy(x.name) ? x.name : label;
        f.amc = truthy(x.issuer) ? x.issuer : "";
        f.nj = viaNJ;
        f.assetClass = label;
        f.ter = 0;
        f.noCost = true;
        f.entered = true;
        x.f = f;
        switch (kind) {
            case "stock", "ipo" -> {
                f.category = kind.equals("ipo") ? "IPO" : "Direct equity";
                f.type = "equity";
                f.equity = 1;
                f.cagr3 = round(own, 1);
                f.top = new ArrayList<>(Collections.singletonList(x.name));
            }
            case "gold" -> {
                f.category = "Gold";
                f.type = "gold";
                f.equity = 0;
                f.cagr3 = round(own, 1);
            }
            default -> { // bond / fd: the coupon or deposit rate is the return
                String rating = truthy(h.get("rating")) ? s(h.get("rating")) : null;
                f.category = kind.equals("fd") ? ("Bank".equals(rating) ? "Bank FD" : "Corporate FD") : "Bond";
                f.type = "debt";
                f.equity = 0;
                f.cagr3 = or(h.get("rate"), 0);
                f.rating = rating == null ? "Unrated" : rating;
                f.maturity = or(h.get("maturity"), 0);
            }
        }
        return x;
    }

    private record Overlap(double pct, List<String> common) {}

    private static Overlap overlapPct(F a, F b) {
        if (a.top.isEmpty() || b.top.isEmpty()) return null;
        Set<String> set = new HashSet<>(a.top);
        List<String> common = b.top.stream().filter(set::contains).collect(Collectors.toList());
        return new Overlap(round((double) common.size() / Math.min(a.top.size(), b.top.size()) * 100), common);
    }

    private static double sum(List<H> hs, java.util.function.ToDoubleFunction<H> fn) {
        double s = 0;
        for (H h : hs) s += fn.applyAsDouble(h);
        return s;
    }

    private static <T> List<T> filter(List<T> xs, Predicate<T> p) {
        return xs.stream().filter(p).collect(Collectors.toCollection(ArrayList::new));
    }

    private static String cap(String s) { return s.isEmpty() ? s : Character.toUpperCase(s.charAt(0)) + s.substring(1); }

    /**
     * Analyse one portfolio. {@code input} has the same shape as the web form
     * (name, age, city, goal{name,amount,years}, sip, taxSlab, taxRegime,
     * used80C, holdings[], family?). {@code cfg} is the scan configuration.
     */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> analyse(Map<String, Object> input, Map<String, Object> cfg) {
        List<H> holdings = new ArrayList<>();
        for (Object o : arr(input.get("holdings"))) {
            Map<String, Object> raw = map(o);
            if (raw == null) continue;
            H h = normalise(raw, cfg);
            if (h != null && h.value > 0) holdings.add(h);
        }
        List<H> mfs = filter(holdings, h -> h.kind.equals("mf"));
        Map<String, Object> ref = map(cfg.get("referenceRates"));
        if (ref == null) ref = obj("inflation", 4.5, "taxSlab", 30, "dicgcLimit", 500000);
        double inflation = d(ref.get("inflation"), 4.5), dicgcLimit = d(ref.get("dicgcLimit"), 500000);
        double slab = input.get("taxSlab") != null ? d(input.get("taxSlab"), 0) : d(ref.get("taxSlab"), 30);
        Map<String, Object> goal = map(input.get("goal"));
        double goalYears = d(goal.get("years"), 0), goalAmount = d(goal.get("amount"), 0);
        String goalName = s(goal.get("name"));
        double inputSip = d(input.get("sip"), 0);

        double totalValue = sum(holdings, h -> h.value);
        double totalInvested = sum(holdings, h -> h.invested);
        double njValue = sum(filter(holdings, h -> h.f.nj), h -> h.value);
        double njShare = totalValue != 0 ? njValue / totalValue : 0;
        String status = njShare >= 0.95 ? "nj_client" : njShare > 0 ? "mixed" : "non_nj";
        Map<String, Object> categoryTER = map(cfg.get("categoryTER"));

        // ---------------------------------------------------------- Cost
        List<Map<String, Object>> costRows = new ArrayList<>();
        for (H h : mfs) {
            double median = categoryTER.get(h.f.category) != null ? d(categoryTER.get(h.f.category), 1.0) : 1.0;
            double excessPct = Math.max(0, h.f.ter - median);
            costRows.add(obj("fund", h.f.name, "nj", h.f.nj, "ter", h.f.ter, "median", median,
                    "extraPerYear", round(h.value * excessPct / 100)));
        }
        double extraCost = costRows.stream().mapToDouble(r -> (double) r.get("extraPerYear")).sum();
        double extra10y = round(extraCost * ((Math.pow(1.12, 10) - 1) / 0.12));
        double mfValue = sum(mfs, h -> h.value);
        double wTER = mfValue != 0 ? sum(mfs, h -> h.f.ter * h.value) / mfValue : 0;
        double costPenalty = clamp((extraCost / Math.max(totalValue, 1)) * 100 * 10, 0, 20);

        // ---------------------------------------------------------- Overlap
        List<Map<String, Object>> pairs = new ArrayList<>();
        for (int i = 0; i < mfs.size(); i++)
            for (int j = i + 1; j < mfs.size(); j++) {
                if (mfs.get(i).f.id.equals(mfs.get(j).f.id)) continue; // same scheme held twice
                Overlap o = overlapPct(mfs.get(i).f, mfs.get(j).f);
                if (o != null && o.pct() >= 50)
                    pairs.add(obj("a", mfs.get(i).f.name, "b", mfs.get(j).f.name, "pct", o.pct(),
                            "common", new ArrayList<>(o.common().subList(0, Math.min(5, o.common().size())))));
            }
        pairs.sort((x, y) -> Double.compare((double) y.get("pct"), (double) x.get("pct")));
        Set<String> overlapFunds = new LinkedHashSet<>();
        for (Map<String, Object> p : pairs) { overlapFunds.add((String) p.get("a")); overlapFunds.add((String) p.get("b")); }
        double overlapPenalty = clamp(pairs.stream().mapToDouble(p -> ((double) p.get("pct") - 40) / 15).sum(), 0, 15);

        // ---------------------------------------------------------- Performance
        Map<String, Object> benchmarks = map(cfg.get("benchmarks"));
        List<Map<String, Object>> perf = new ArrayList<>();
        for (H h : holdings) {
            if (!List.of("mf", "stock", "ipo").contains(h.kind)) continue;
            Map<String, Object> bm = map(benchmarks.get(h.f.type));
            if (bm == null) bm = map(benchmarks.get("equity"));
            double bmCagr = d(bm.get("cagr3"), 0);
            double gap = round(h.f.cagr3 - bmCagr, 1);
            String verdict = gap >= 1 ? "beating" : gap > -1.5 ? "in_line" : "trailing";
            double atBenchmark = h.invested * Math.pow(1 + bmCagr / 100, h.years(3));
            perf.add(obj("id", h.f.id, "fund", h.f.name, "nj", h.f.nj, "category", h.f.category, "type", h.f.type, "kind", h.kind,
                    "live", h.f.isLive, "asOf", truthy(h.f.asOf) ? h.f.asOf : null, "stale", h.f.stale,
                    "cagr3", h.f.cagr3, "benchmark", bm.get("name"), "benchmarkCagr3", bmCagr, "gap", gap, "verdict", verdict,
                    "value", h.value, "invested", h.invested, "ownCagr", round(cagr(h.invested, h.value, h.years(3)), 1),
                    "missedGain", Math.max(0, round(atBenchmark - h.value))));
        }
        List<Map<String, Object>> trailing = filter(perf, p -> "trailing".equals(p.get("verdict")));
        double missedGain = trailing.stream().mapToDouble(p -> (double) p.get("missedGain")).sum();
        double tv = totalValue;
        double perfPenalty = clamp(trailing.stream().mapToDouble(p -> Math.abs((double) p.get("gap")) * ((double) p.get("value") / tv) * 3).sum()
                + trailing.size() * 1.5, 0, 25);

        // ---------------------------------------------------------- Allocation
        double equityShare = totalValue != 0 ? sum(holdings, h -> h.f.equity * h.value) / totalValue : 0;
        double recEq = recommendedEquity(goalYears);
        double allocGap = equityShare - recEq;
        String allocVerdict = allocGap > 0.1 ? "too_aggressive" : allocGap < -0.35 && goalYears > 7 ? "too_conservative" : "ok";
        double allocPenalty = allocVerdict.equals("ok") ? 0 : clamp(Math.abs(allocGap) * 16, 0, 20);

        // ---------------------------------------------------------- Goal gap
        Map<String, Object> expected = map(cfg.get("expectedReturn"));
        double expRate = equityShare * d(expected.get("equity"), 12) + (1 - equityShare) * d(expected.get("debt"), 7);
        double projected = futureValue(totalValue, inputSip, expRate, goalYears);
        double progress = projected / goalAmount;
        double shortfall = Math.max(0, goalAmount - projected);
        double r = expRate / 100 / 12, n = goalYears * 12;
        double extraSip = shortfall > 0 ? round(shortfall / (((Math.pow(1 + r, n) - 1) / r) * (1 + r)), -2) : 0;
        double goalPenalty = progress >= 1 ? 0 : clamp((1 - progress) * 20, 0, 20);

        // ---------------------------------------------------------- Fixed income (FDs, bonds)
        List<H> fixed = filter(holdings, h -> h.kind.equals("fd") || h.kind.equals("bond"));
        double fixedValue = sum(fixed, h -> h.value);
        List<Map<String, Object>> fiRows = new ArrayList<>();
        for (H h : fixed) {
            double postTax = round(h.f.cagr3 * (1 - slab / 100), 2);
            fiRows.add(obj("name", h.f.name, "kind", h.kind, "nj", h.f.nj, "value", h.value, "rate", h.f.cagr3, "postTax", postTax,
                    "real", round(postTax - inflation, 2), "rating", h.f.rating, "maturity", h.f.maturity,
                    "issuer", truthy(h.issuer) ? h.issuer : h.f.name,
                    "lowRating", LOW_RATINGS.contains(h.f.rating), "beyondGoal", h.f.maturity > goalYears));
        }
        List<Map<String, Object>> belowInflation = filter(fiRows, x -> (double) x.get("real") < 0);
        List<Map<String, Object>> lowRated = filter(fiRows, x -> (boolean) x.get("lowRating"));
        List<Map<String, Object>> beyondGoal = filter(fiRows, x -> (boolean) x.get("beyondGoal"));
        Map<String, Double> perBank = new LinkedHashMap<>();
        for (Map<String, Object> x : fiRows)
            if ("fd".equals(x.get("kind")) && "Bank".equals(x.get("rating")))
                perBank.merge((String) x.get("issuer"), (double) x.get("value"), Double::sum);
        List<Map<String, Object>> uninsured = new ArrayList<>();
        perBank.forEach((bank, v) -> { if (v > dicgcLimit) uninsured.add(obj("bank", bank, "value", v, "uninsured", v - dicgcLimit)); });
        java.util.function.ToDoubleFunction<List<Map<String, Object>>> share =
                l -> tv != 0 ? l.stream().mapToDouble(x -> (double) x.get("value")).sum() / tv : 0;
        double fiPenalty = clamp(share.applyAsDouble(belowInflation) * 12 + share.applyAsDouble(lowRated) * 30
                + beyondGoal.size() * 1.5 + uninsured.size() * 1.5, 0, 15);
        List<String> fiIssues = new ArrayList<>();
        if (!belowInflation.isEmpty()) fiIssues.add(belowInflation.size() + " earn" + (belowInflation.size() > 1 ? "" : "s") + " less than inflation after tax");
        if (!lowRated.isEmpty()) fiIssues.add(lowRated.size() + " rated A or below");
        if (!uninsured.isEmpty()) fiIssues.add("₹" + fmt(uninsured.stream().mapToDouble(u -> (double) u.get("uninsured")).sum()) + " above the ₹" + fmt(dicgcLimit) + " DICGC cover");
        if (!beyondGoal.isEmpty()) fiIssues.add(beyondGoal.size() + " mature" + (beyondGoal.size() > 1 ? "" : "s") + " after your goal date");

        // ---------------------------------------------------------- Concentration (stocks, IPOs)
        List<H> direct = filter(holdings, h -> h.kind.equals("stock") || h.kind.equals("ipo"));
        List<Map<String, Object>> bigOnes = new ArrayList<>();
        for (H h : direct) if (h.value / totalValue > 0.1) bigOnes.add(obj("name", h.f.name, "share", round(h.value / totalValue * 100)));
        double ipoShare = tv != 0 ? sum(filter(holdings, h -> h.kind.equals("ipo")), h -> h.value) / tv : 0;
        List<Map<String, Object>> doubled = new ArrayList<>();
        for (H h : direct) {
            List<String> in = mfs.stream().filter(m -> m.f.top.contains(h.name)).map(m -> m.f.name).collect(Collectors.toList());
            if (!in.isEmpty()) doubled.add(obj("name", h.f.name, "funds", in));
        }
        List<Map<String, Object>> ipoLosers = new ArrayList<>();
        for (H h : holdings) if (h.kind.equals("ipo") && h.value < h.invested) ipoLosers.add(obj("name", h.f.name, "lossPct", round((1 - h.value / h.invested) * 100)));
        double concPenalty = clamp(bigOnes.stream().mapToDouble(b -> ((double) b.get("share") - 10) * 0.6).sum()
                + Math.max(0, ipoShare - 0.1) * 40 + doubled.size() * 1.5 + ipoLosers.size() * 1.5, 0, 15);
        List<String> concIssues = new ArrayList<>();
        if (!bigOnes.isEmpty()) concIssues.add(bigOnes.stream().map(b -> b.get("name") + " is " + str((double) b.get("share")) + "%").collect(Collectors.joining(", ")) + " of your portfolio");
        if (ipoShare > 0.1) concIssues.add("IPOs are " + str(round(ipoShare * 100)) + "% of your money");
        if (!ipoLosers.isEmpty()) concIssues.add(ipoLosers.size() + " IPO" + (ipoLosers.size() > 1 ? "s are" : " is") + " below the issue price");
        if (!doubled.isEmpty()) concIssues.add(doubled.stream().map(x -> (String) x.get("name")).collect(Collectors.joining(", ")) + " also sit" + (doubled.size() > 1 ? "" : "s") + " inside your funds");

        // ---------------------------------------------------------- Score
        double score = round(clamp(100 - costPenalty - overlapPenalty - perfPenalty - allocPenalty - goalPenalty - fiPenalty - concPenalty, 5, 99));
        String grade = score >= 80 ? "Healthy" : score >= 65 ? "Fair" : score >= 45 ? "Needs attention" : "At risk";

        List<Map<String, Object>> checks = new ArrayList<>();
        long distinctMf = mfs.stream().map(h -> h.f.id).distinct().count();
        checks.add(obj("key", "cost", "title", "Cost", "severity", sev(costPenalty), "penalty", round(costPenalty, 1),
                "metric", extraCost, "metricLabel", "extra cost per year",
                "fact", extraCost > 0
                        ? "Your funds cost about ₹" + fmt(extraCost) + " a year more than the category median (≈₹" + fmt(extra10y) + " over 10 years)."
                        : "Your weighted expense ratio of " + str(round(wTER, 2)) + "% is at or below category medians.",
                "data", obj("weightedTER", round(wTER, 2), "extraPerYear", extraCost, "extraOver10y", extra10y, "rows", costRows)));
        checks.add(obj("key", "overlap", "title", "Overlap", "severity", sev(overlapPenalty), "penalty", round(overlapPenalty, 1),
                "metric", pairs.isEmpty() ? 0.0 : pairs.get(0).get("pct"), "metricLabel", "highest overlap",
                "fact", !pairs.isEmpty()
                        ? overlapFunds.size() + " of your " + distinctMf + " funds hold mostly the same stocks (up to " + str((double) pairs.get(0).get("pct")) + "% overlap)."
                        : "Your funds hold different stocks, so you are genuinely diversified.",
                "data", obj("pairs", pairs)));
        boolean nonMfTrailing = trailing.stream().anyMatch(t -> t.get("kind") != null && !"mf".equals(t.get("kind")));
        String perfFact;
        if (!trailing.isEmpty()) {
            Map<String, Object> w = trailing.stream().sorted(Comparator.comparingDouble(p -> (double) p.get("gap"))).findFirst().get();
            boolean allMf = trailing.stream().allMatch(t -> t.get("kind") == null || "mf".equals(t.get("kind")));
            perfFact = trailing.size() + " " + (nonMfTrailing ? "holding" : "fund") + (trailing.size() > 1 ? "s have" : " has")
                    + " trailed the benchmark" + (allMf ? " over 3 years" : "") + " (worst: " + w.get("fund") + " at " + str((double) w.get("cagr3"))
                    + "% vs " + w.get("benchmark") + " " + str((double) w.get("benchmarkCagr3")) + "%).";
        } else perfFact = "Every fund is keeping pace with or beating its benchmark over 3 years.";
        checks.add(obj("key", "performance", "title", "Performance", "severity", sev(perfPenalty), "penalty", round(perfPenalty, 1),
                "metric", (double) trailing.size(), "metricLabel", nonMfTrailing ? "holdings trailing benchmark" : "funds trailing benchmark",
                "fact", perfFact, "data", obj("funds", perf, "missedGain", missedGain)));
        String eqPct = str(round(equityShare * 100)), recPct = str(round(recEq * 100)), gy = str(goalYears);
        checks.add(obj("key", "allocation", "title", "Allocation", "severity", sev(allocPenalty), "penalty", round(allocPenalty, 1),
                "metric", round(equityShare * 100), "metricLabel", "equity share",
                "fact", allocVerdict.equals("too_aggressive")
                        ? "You are " + eqPct + "% in equity, but your goal is " + gy + " year" + (goalYears > 1 ? "s" : "") + " away (suggested: up to " + recPct + "%)."
                        : allocVerdict.equals("too_conservative")
                        ? "You are only " + eqPct + "% in equity for a goal " + gy + " years away (suggested: about " + recPct + "%)."
                        : "Your " + eqPct + "% equity mix suits a goal " + gy + " years away.",
                "data", obj("equity", round(equityShare * 100), "debt", round((1 - equityShare) * 100), "recommendedEquity", round(recEq * 100), "verdict", allocVerdict)));
        String goalLower = goalName == null ? "" : goalName.toLowerCase(Locale.ROOT);
        checks.add(obj("key", "goal", "title", "Goal gap", "severity", sev(goalPenalty), "penalty", round(goalPenalty, 1),
                "metric", round(Math.min(progress, 9.99) * 100), "metricLabel", "of goal reached",
                "fact", progress >= 1
                        ? "At your current SIP you are on track to reach " + str(round(progress * 100)) + "% of your " + goalLower + " goal."
                        : "At your current SIP you reach about " + str(round(progress * 100)) + "% of your " + goalLower + " goal; adding about ₹" + fmt(extraSip) + " a month closes the gap.",
                "data", obj("goal", goal, "projected", round(projected), "progress", round(progress * 100), "shortfall", round(shortfall),
                        "extraSipNeeded", extraSip, "expectedReturn", round(expRate, 1))));
        if (!fixed.isEmpty()) {
            double realW = fixedValue != 0 ? fiRows.stream().mapToDouble(x -> (double) x.get("real") * (double) x.get("value")).sum() / fixedValue : 0;
            checks.add(obj("key", "fixedIncome", "title", "Fixed income", "severity", sev(fiPenalty), "penalty", round(fiPenalty, 1),
                    "metric", round(realW, 1), "metricLabel", "real return after tax & inflation",
                    "fact", !fiIssues.isEmpty() ? "Of your " + fixed.size() + " FDs and bonds: " + String.join("; ", fiIssues) + "."
                            : "Your FDs and bonds beat inflation after tax, are well rated and mature in time for your goal.",
                    "data", obj("rows", fiRows, "taxSlab", slab, "inflation", inflation, "dicgcLimit", dicgcLimit,
                            "belowInflation", names(belowInflation), "lowRated", names(lowRated), "uninsured", uninsured,
                            "beyondGoal", names(beyondGoal), "referenceAsOf", ref.get("asOf"))));
        }
        if (!direct.isEmpty()) {
            checks.add(obj("key", "concentration", "title", "Stocks & IPOs", "severity", sev(concPenalty), "penalty", round(concPenalty, 1),
                    "metric", !bigOnes.isEmpty() ? bigOnes.stream().mapToDouble(b -> (double) b.get("share")).max().getAsDouble() : round(share.applyAsDouble(toRows(direct)) * 100),
                    "metricLabel", !bigOnes.isEmpty() ? "in a single stock" : "in direct stocks & IPOs",
                    "fact", !concIssues.isEmpty() ? String.join("; ", concIssues) + "." : "Your direct stocks and IPOs are a sensible slice of the portfolio.",
                    "data", obj("bigOnes", bigOnes, "ipoShare", round(ipoShare * 100), "ipoLosers", ipoLosers, "doubled", doubled)));
        }

        // ---------------------------------------------------------- NJ recommendations
        Map<String, Object> njAlternatives = map(cfg.get("njAlternatives"));
        List<Map<String, Object>> njSuggestions = new ArrayList<>();
        for (Map<String, Object> p : perf) {
            if ((boolean) p.get("nj") || njSuggestions.stream().anyMatch(s -> Objects.equals(s.get("replace"), p.get("fund")))) continue;
            boolean overlapping = overlapFunds.contains((String) p.get("fund"));
            boolean costly = costRows.stream().filter(c -> Objects.equals(c.get("fund"), p.get("fund"))).findFirst()
                    .map(c -> (double) c.get("extraPerYear") > 0).orElse(false);
            String verdict = (String) p.get("verdict");
            if (!verdict.equals("trailing") && !overlapping && !costly) continue;
            Map<String, Object> alt = fundById(cfg, njAlternatives.get(p.get("category")));
            double pc = (double) p.get("cagr3");
            if (alt == null || d(alt.get("cagr3"), 0) <= pc) continue;
            String kind = (String) p.get("kind");
            Map<String, Object> alt2 = kind.equals("mf") ? alt : fundById(cfg, njAlternatives.get("Flexi Cap"));
            if (!kind.equals("mf") && (alt2 == null || !verdict.equals("trailing"))) continue;
            double a3 = d(alt2.get("cagr3"), 0);
            njSuggestions.add(obj("kind", kind, "replace", p.get("fund"), "replaceCagr3", pc, "with", alt2.get("id"), "withName", alt2.get("name"),
                    "withCagr3", a3, "withTer", d(alt2.get("ter"), 0), "upliftPct", round(a3 - pc, 1),
                    "fromVal", str(pc) + "%", "toVal", str(a3) + "%", "uplift", "+" + str(round(a3 - pc, 1)) + "% a year",
                    "metricName", kind.equals("mf") ? "3-year return" : "return a year",
                    "reason", verdict.equals("trailing") ? (kind.equals("mf") ? "trailing benchmark" : "trailing the Nifty 50") : overlapping ? "duplicate holdings" : "high cost"));
        }
        Map<String, Object> prod = map(cfg.get("njProducts"));
        if (prod == null) prod = new LinkedHashMap<>();
        Set<String> seenFi = new HashSet<>();
        for (Map<String, Object> x : fiRows) {
            if ((boolean) x.get("nj") || !seenFi.add((String) x.get("name"))) continue;
            if ((double) x.get("real") < 0 && truthy(prod.get("arbitrage"))) {
                Map<String, Object> arb = fundById(cfg, prod.get("arbitrage"));
                if (arb != null) njSuggestions.add(obj("kind", x.get("kind"), "replace", x.get("name"), "with", arb.get("id"), "withName", arb.get("name"),
                        "fromVal", str((double) x.get("postTax")) + "%", "toVal", str(d(arb.get("cagr3"), 0)) + "%",
                        "uplift", "Lower tax", "metricName", "after tax vs 3-year return",
                        "reason", "earns " + str((double) x.get("postTax")) + "% after " + str(slab) + "% tax, below " + str(inflation) + "% inflation; arbitrage funds are taxed as equity",
                        "withTer", d(arb.get("ter"), 0)));
            } else if (((boolean) x.get("lowRating") || (boolean) x.get("beyondGoal")) && prod.get("aaaBond") != null) {
                Map<String, Object> aaa = map(prod.get("aaaBond"));
                njSuggestions.add(obj("kind", x.get("kind"), "replace", x.get("name"), "with", null, "withName", aaa.get("name"),
                        "fromVal", x.get("rating"), "toVal", aaa.get("rating"), "uplift", "Safer", "metricName", "credit rating",
                        "reason", (boolean) x.get("lowRating") ? "rated " + x.get("rating") + ", which carries default risk"
                                : "matures in " + str((double) x.get("maturity")) + " years, after your goal",
                        "note", aaa.get("note")));
            }
        }
        if (prod.get("corpFD") != null) {
            Map<String, Object> corp = map(prod.get("corpFD"));
            for (Map<String, Object> u : uninsured)
                njSuggestions.add(obj("kind", "fd", "replace", u.get("bank") + " FDs", "with", null, "withName", corp.get("name"),
                        "fromVal", "₹" + fmt((double) u.get("uninsured")) + " uninsured", "toVal", corp.get("rating"), "uplift", "Spread risk", "metricName", "",
                        "reason", "₹" + fmt((double) u.get("value")) + " in one bank is above the ₹" + fmt(dicgcLimit) + " DICGC deposit insurance limit",
                        "note", corp.get("note")));
        }
        if (holdings.stream().anyMatch(h -> h.kind.equals("ipo") && !h.f.nj) && prod.get("ipo") != null) {
            Map<String, Object> ipo = map(prod.get("ipo"));
            njSuggestions.add(obj("kind", "ipo", "replace", "IPO applications elsewhere", "with", null, "withName", ipo.get("name"),
                    "fromVal", "Other app", "toVal", "NJ Wealth partner", "uplift", "One place", "metricName", "", "reason", ipo.get("note")));
        }

        // ---------------------------------------------------------- Tax scan (informational, not scored)
        Map<String, Object> T = map(cfg.get("tax"));
        if (T == null) T = obj("ltcgRate", 12.5, "stcgRate", 20, "ltcgExemption", 125000, "equityLongYears", 1, "goldLongYears", 2, "sec80C", 150000);
        double ltcgRate = d(T.get("ltcgRate"), 12.5), stcgRate = d(T.get("stcgRate"), 20), ltcgExemption = d(T.get("ltcgExemption"), 125000);
        double equityLongYears = d(T.get("equityLongYears"), 1), sec80C = d(T.get("sec80C"), 150000);
        String regime = "old".equals(input.get("taxRegime")) ? "old" : "new";
        List<H> eqTaxed = filter(holdings, h -> (h.kind.equals("mf") && (h.f.equity >= 0.65 || "Arbitrage".equals(h.f.category))) || h.kind.equals("stock") || h.kind.equals("ipo"));
        double ltcg = 0, stcg = 0;
        List<Map<String, Object>> lossRows = new ArrayList<>();
        for (H h : eqTaxed) {
            double gain = h.value - h.invested;
            boolean isLong = or(h.years, 0) >= equityLongYears;
            if (gain > 0 && isLong) ltcg += gain;
            if (gain > 0 && !isLong) stcg += gain;
            if (gain < 0) lossRows.add(obj("name", h.f.name, "loss", -gain));
        }
        double losses = lossRows.stream().mapToDouble(x -> (double) x.get("loss")).sum();
        double harvest = Math.min(ltcg, ltcgExemption);
        double harvestSave = round(harvest * ltcgRate / 100);
        double offStcg = Math.min(losses, stcg), offLtcg = Math.min(losses - offStcg, Math.max(0, ltcg - ltcgExemption));
        double lossSave = round(offStcg * stcgRate / 100 + offLtcg * ltcgRate / 100);
        Double used80C = input.get("used80C") != null ? d(input.get("used80C"), 0) : null;
        double gap80C = regime.equals("old") ? Math.max(0, sec80C - (used80C == null ? 0 : used80C)) : 0;
        double save80C = round(gap80C * slab / 100);
        List<Map<String, Object>> switchRows = new ArrayList<>();
        for (Map<String, Object> s : njSuggestions) {
            if (!truthy(s.get("with")) || !List.of("mf", "stock", "ipo").contains(s.get("kind"))) continue;
            H h = holdings.stream().filter(x -> Objects.equals(x.f.name, s.get("replace"))).findFirst().orElse(null);
            if (h == null) continue;
            switchRows.add(obj("name", s.get("replace"), "to", s.get("withName"), "gain", h.value - h.invested,
                    "long", or(h.years, 0) >= equityLongYears, "uplift", h.value * or(s.get("upliftPct"), 0) / 100));
        }
        double swLong = switchRows.stream().filter(x -> (boolean) x.get("long") && (double) x.get("gain") > 0).mapToDouble(x -> (double) x.get("gain")).sum();
        double swShort = switchRows.stream().filter(x -> !(boolean) x.get("long") && (double) x.get("gain") > 0).mapToDouble(x -> (double) x.get("gain")).sum();
        double switchTax = round(Math.max(0, swLong - ltcgExemption) * ltcgRate / 100 + swShort * stcgRate / 100);
        double switchUplift = round(switchRows.stream().mapToDouble(x -> (double) x.get("uplift")).sum());
        double paybackMonths = switchTax != 0 && switchUplift != 0 ? Math.max(1, round(switchTax / switchUplift * 12)) : 0;
        double taxSave = harvestSave + lossSave + save80C;
        if (!holdings.isEmpty()) {
            List<String> bits = new ArrayList<>();
            if (harvestSave > 0) bits.add("Book about ₹" + fmt(harvest) + " of long-term gains this year tax-free (₹" + fmt(ltcgExemption) + " limit), saving ₹" + fmt(harvestSave) + " of future tax");
            if (lossSave > 0) bits.add("selling " + lossRows.stream().map(x -> (String) x.get("name")).collect(Collectors.joining(", ")) + " at a loss offsets gains and saves about ₹" + fmt(lossSave));
            if (save80C > 0) bits.add("₹" + fmt(gap80C) + " of your 80C limit is unused (about ₹" + fmt(save80C) + " tax under the old regime)");
            if (!switchRows.isEmpty()) bits.add(switchTax > 0
                    ? "switching to the suggested NJ schemes costs about ₹" + fmt(switchTax) + " in tax, earned back in about " + str(paybackMonths) + " month" + (paybackMonths > 1 ? "s" : "") + " by the higher return"
                    : "switching to the suggested NJ schemes costs no tax, as the gains fit within the ₹" + fmt(ltcgExemption) + " exemption");
            Map<String, Object> rules = obj("ltcgRate", ltcgRate, "stcgRate", stcgRate, "ltcgExemption", ltcgExemption, "equityLongYears", equityLongYears,
                    "sec80C", sec80C, "asOf", T.get("asOf"), "source", T.get("source"));
            checks.add(obj("key", "tax", "title", "Tax scan", "severity", taxSave >= 25000 ? "medium" : taxSave > 0 ? "low" : "good", "penalty", 0.0,
                    "metric", taxSave, "metricLabel", "tax you could save",
                    "fact", !bits.isEmpty() ? cap(String.join("; ", bits)) + "." : "Nothing to harvest this year, and no tax leaks found.",
                    "data", obj("regime", regime, "slab", slab, "ltcg", round(ltcg), "stcg", round(stcg), "losses", round(losses), "lossHoldings", lossRows,
                            "harvest", round(harvest), "harvestSave", harvestSave, "lossSave", lossSave, "used80C", used80C, "gap80C", gap80C, "save80C", save80C,
                            "switchRows", switchRows, "switchTax", switchTax, "switchUpliftPerYear", switchUplift, "paybackMonths", paybackMonths, "totalSave", taxSave,
                            "rules", rules)));
        }

        List<Map<String, Object>> njUnderperformers = filter(perf, p -> (boolean) p.get("nj") && "trailing".equals(p.get("verdict")));
        List<Map<String, Object>> topNJ = new ArrayList<>();
        for (Object o : arr(cfg.get("funds"))) { Map<String, Object> f = map(o); if (truthy(f.get("nj"))) topNJ.add(f); }
        topNJ.sort((a, b) -> Double.compare(d(b.get("cagr3"), 0), d(a.get("cagr3"), 0)));

        // Top 3 actions, ranked by penalty.
        List<Map<String, Object>> ranked = filter(checks, c -> (double) c.get("penalty") > 0);
        ranked.sort((a, b) -> Double.compare((double) b.get("penalty"), (double) a.get("penalty")));
        List<Map<String, Object>> actions = new ArrayList<>();
        for (Map<String, Object> c : ranked.subList(0, Math.min(3, ranked.size()))) {
            String key = (String) c.get("key");
            actions.add(switch (key) {
                case "cost" -> obj("key", key, "title", "Cut ₹" + fmt(extraCost) + "/yr in excess fees", "detail", "Move high-cost schemes to lower-cost alternatives in the same category.");
                case "overlap" -> obj("key", key, "title", "Merge " + overlapFunds.size() + " look-alike funds", "detail", "Hold one fund per style instead of several that own the same stocks.");
                case "performance" -> obj("key", key, "title", "Replace " + trailing.size() + " lagging fund" + (trailing.size() > 1 ? "s" : ""), "detail", "Together they are about ₹" + fmt(missedGain) + " behind what the benchmark would have earned.");
                case "allocation" -> obj("key", key, "title", allocVerdict.equals("too_aggressive") ? "De-risk toward " + recPct + "% equity" : "Raise equity toward " + recPct + "%", "detail", "Rebalance so the portfolio matches when you need the money.");
                case "fixedIncome" -> obj("key", key, "title", !belowInflation.isEmpty() ? "Fix " + belowInflation.size() + " FD" + (belowInflation.size() > 1 ? "s" : "") + " losing to inflation"
                        : !lowRated.isEmpty() ? "Move " + lowRated.size() + " low-rated FD" + (lowRated.size() > 1 ? "s/bonds" : "/bond") + " to AAA" : "Rebalance your FDs and bonds", "detail", String.join("; ", fiIssues) + ".");
                case "concentration" -> obj("key", key, "title", !bigOnes.isEmpty() ? "Trim " + bigOnes.get(0).get("name") + " below 10%" : "Cut your IPO exposure", "detail", String.join("; ", concIssues) + ".");
                case "goal" -> obj("key", key, "title", "Add ₹" + fmt(extraSip) + "/month to your SIP", "detail", "That closes the gap on your " + goalLower + " goal.");
                default -> obj("key", key, "title", c.get("title"), "detail", c.get("fact"));
            });
        }

        // ---------------------------------------------------------- Output
        Map<String, Object> investor = obj("name", input.get("name"), "age", input.get("age"), "city", truthy(input.get("city")) ? input.get("city") : "",
                "goal", goal, "sip", input.get("sip"), "taxRegime", regime);
        List<Map<String, Object>> mix = new ArrayList<>();
        KIND_LABEL.forEach((k, label) -> {
            List<H> hs = filter(holdings, h -> h.kind.equals(k));
            if (hs.isEmpty()) return;
            double v = sum(hs, h -> h.value);
            mix.add(obj("kind", k, "label", label, "value", v, "share", tv != 0 ? round(v / tv * 100, 1) : 0.0,
                    "njValue", sum(filter(hs, h -> h.f.nj), h -> h.value), "count", (double) hs.size()));
        });
        List<Map<String, Object>> holdingsOut = new ArrayList<>();
        for (H h : holdings) {
            Map<String, Object> m = obj("id", h.f.id, "kind", h.kind);
            if (truthy(h.owner)) m.put("owner", h.owner);
            m.putAll(obj("name", h.f.name, "amc", h.f.amc, "nj", h.f.nj, "category", h.f.category, "value", h.value, "invested", h.invested, "equity", h.f.equity));
            if (truthy(h.f.rating)) m.putAll(obj("rating", h.f.rating, "rate", h.f.cagr3, "maturity", h.f.maturity));
            holdingsOut.add(m);
        }
        Map<String, Object> ds = map(cfg.get("dataStatus"));
        if (ds == null) ds = obj("mode", "illustrative", "sources", cfg.get("referenceSources") == null ? List.of() : cfg.get("referenceSources"));
        Map<String, Object> eqBm = map(benchmarks.get("equity"));
        Map<String, Object> data = obj("mode", ds.get("mode"), "asOf", truthy(ds.get("asOf")) ? ds.get("asOf") : null,
                "benchmarkLive", eqBm != null && truthy(eqBm.get("isLive")),
                "liveFunds", holdings.stream().filter(h -> h.f.isLive).map(h -> h.f.name).collect(Collectors.toList()),
                "illustrativeFunds", holdings.stream().filter(h -> !h.f.isLive && !h.f.entered).map(h -> h.f.name).collect(Collectors.toList()),
                "investorEntered", holdings.stream().filter(h -> h.f.entered).map(h -> h.f.name).collect(Collectors.toList()),
                "referenceRates", ref, "terSource", "category medians and scheme factsheets in config (update monthly)",
                "sources", ds.get("sources") == null ? List.of() : ds.get("sources"));

        List<Map<String, Object>> topOut = new ArrayList<>();
        for (Map<String, Object> f : topNJ)
            topOut.add(obj("id", f.get("id"), "name", f.get("name"), "category", f.get("category"), "cagr3", f.get("cagr3"),
                    "cagr5", f.get("cagr5"), "ter", f.get("ter"), "risk", f.get("risk")));

        Map<String, Object> out = obj(
                "investor", investor,
                "family", input.get("family"),
                "status", status, "njShare", round(njShare * 100),
                "totals", obj("value", totalValue, "invested", totalInvested, "gain", totalValue - totalInvested,
                        "gainPct", totalInvested != 0 ? round((totalValue / totalInvested - 1) * 100, 1) : 0.0, "funds", (double) holdings.size()),
                "mix", mix, "score", score, "grade", grade, "checks", checks, "actions", actions, "njSuggestions", njSuggestions,
                "njUnderperformers", njUnderperformers, "topNJ", topOut, "holdings", holdingsOut,
                "benchmarks", benchmarks, "data", data);
        return (Map<String, Object>) normalize(out);
    }

    private static List<Map<String, Object>> toRows(List<H> hs) {
        List<Map<String, Object>> l = new ArrayList<>();
        for (H h : hs) l.add(obj("value", h.value));
        return l;
    }

    private static List<String> names(List<Map<String, Object>> rows) {
        return rows.stream().map(x -> (String) x.get("name")).collect(Collectors.toList());
    }

    private static String sev(double p) { return p >= 10 ? "high" : p >= 4 ? "medium" : p > 0 ? "low" : "good"; }

    /** Doubles that are whole numbers become longs so JSON matches the web engine (54, not 54.0). */
    @SuppressWarnings("unchecked")
    public static Object normalize(Object o) {
        if (o instanceof Double x) return num(x);
        if (o instanceof Float x) return num(x);
        if (o instanceof Integer x) return (long) x;
        if (o instanceof Map<?, ?> m) {
            Map<String, Object> c = new LinkedHashMap<>();
            m.forEach((k, v) -> c.put((String) k, normalize(v)));
            return c;
        }
        if (o instanceof List<?> l) {
            List<Object> c = new ArrayList<>(l.size());
            for (Object v : l) c.add(normalize(v));
            return c;
        }
        return o;
    }

    /** engine.js fmt() for templates. */
    public static String fmtAmount(double n) { return fmt(n); }
}
