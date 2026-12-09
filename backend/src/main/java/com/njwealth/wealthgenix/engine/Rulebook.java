package com.njwealth.wealthgenix.engine;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.io.InputStream;
import java.util.*;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static com.njwealth.wealthgenix.engine.Js.*;

/**
 * Line-for-line port of web/js/rules.js. Runs every rule in rulebook.json
 * (synced from web/js/rulebook.js) against an X-Ray analysis and returns the
 * rules that fired, each with its finished finding. The AI model only
 * explains these; it never decides whether a rule applies.
 * Parity with the web version is checked by RulebookParityTest.
 */
public final class Rulebook {
    private Rulebook() {}

    private static final Map<String, Integer> SEV_ORDER = Map.of("high", 0, "medium", 1, "low", 2, "info", 3, "good", 4);
    private static final double EQUITY_MF = 0.65;
    private static final int MAX_MATCHES = 3;
    private static final Pattern REGULAR = Pattern.compile("\\bregular\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern IDCW = Pattern.compile("\\b(idcw|dividend)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern PHYSICAL = Pattern.compile("physical|jewel|coin|bar\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern PLACEHOLDER = Pattern.compile("\\{(\\w+)(?:\\|(\\w+))?\\}");

    private static Map<String, Object> book;

    /** The rulebook from the classpath (src/main/resources/rulebook.json). */
    public static synchronized Map<String, Object> book() {
        if (book == null) {
            try (InputStream in = Rulebook.class.getResourceAsStream("/rulebook.json")) {
                ObjectMapper m = JsonMapper.builder().build();
                book = in == null ? obj("version", null, "rules", List.of()) : m.readValue(in, new TypeReference<Map<String, Object>>() {});
            } catch (IOException e) {
                book = obj("version", null, "rules", List.of());
            }
        }
        return book;
    }

    // ------------------------------------------------------------------ helpers
    private static Double dn(Object o) { return o instanceof Number n ? n.doubleValue() : null; }
    private static double pctOf(double v, double total) { return total != 0 ? round(v / total * 100, 1) : 0; }
    private static double sum(List<Map<String, Object>> l) { double s = 0; for (Map<String, Object> h : l) s += d(h.get("value"), 0); return s; }
    private static String sv(Object o) { return o == null ? "" : o.toString(); }
    private static List<Map<String, Object>> maps(Object o) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object x : arr(o)) if (x instanceof Map) out.add(map(x));
        return out;
    }
    private static List<Map<String, Object>> filter(List<Map<String, Object>> l, Predicate<Map<String, Object>> p) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> x : l) if (p.test(x)) out.add(x);
        return out;
    }
    private static Map<String, Object> find(List<Map<String, Object>> l, Predicate<Map<String, Object>> p) {
        for (Map<String, Object> x : l) if (p.test(x)) return x;
        return null;
    }
    private static <T> long distinct(List<Map<String, Object>> l, Function<Map<String, Object>, T> key) {
        Set<T> s = new HashSet<>();
        for (Map<String, Object> x : l) s.add(key.apply(x));
        return s.size();
    }

    /** Facts the rules can test: { P: portfolio fields, lists: item lists }. */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> context(Map<String, Object> a, Map<String, Object> cfg) {
        if (cfg == null) cfg = Map.of();
        Map<String, Map<String, Object>> C = new LinkedHashMap<>();
        for (Map<String, Object> c : maps(a.get("checks"))) C.put(sv(c.get("key")), c);
        Map<String, Object> totals = map(a.get("totals")) != null ? map(a.get("totals")) : Map.of();
        final double V = d(totals.get("value"), 0);
        List<Map<String, Object>> H = maps(a.get("holdings"));
        List<Map<String, Object>> cfgFunds = maps(cfg.get("funds"));
        Function<Object, Map<String, Object>> fundCfg = id -> { Map<String, Object> f = find(cfgFunds, x -> Objects.equals(x.get("id"), id)); return f != null ? f : Map.of(); };
        Function<String, Map<String, Object>> data = k -> C.containsKey(k) ? map(C.get(k).get("data")) : null;
        List<Map<String, Object>> perf = data.apply("performance") != null ? maps(data.apply("performance").get("funds")) : List.of();
        List<Map<String, Object>> costRows = data.apply("cost") != null ? maps(data.apply("cost").get("rows")) : List.of();
        List<Map<String, Object>> mfH = filter(H, h -> "mf".equals(h.get("kind")));
        Function<List<String>, Double> catPct = cats -> pctOf(sum(filter(mfH, h -> cats.contains(sv(h.get("category"))))), V);
        Function<List<String>, Long> catCount = cats -> distinct(filter(mfH, h -> cats.contains(sv(h.get("category")))), h -> h.get("id"));
        Map<String, Object> categoryTER = map(cfg.get("categoryTER")) != null ? map(cfg.get("categoryTER")) : Map.of();

        // ---- per mutual fund
        List<Map<String, Object>> funds = new ArrayList<>();
        for (Map<String, Object> h : mfH) {
            Map<String, Object> f = fundCfg.apply(h.get("id"));
            Map<String, Object> p = find(perf, x -> Objects.equals(x.get("id"), h.get("id")));
            if (p == null) p = Map.of();
            Map<String, Object> c = find(costRows, x -> Objects.equals(x.get("fund"), h.get("name")));
            if (c == null) c = Map.of();
            Double ter = dn(f.get("ter")) != null ? dn(f.get("ter")) : dn(c.get("ter"));
            Double median = dn(c.get("median")) != null ? dn(c.get("median")) : dn(categoryTER.get(sv(h.get("category"))));
            Double pc3 = dn(p.get("cagr3"));
            Double gap = dn(p.get("gap"));
            String name = sv(h.get("name"));
            double invested = d(h.get("invested"), 0), value = d(h.get("value"), 0);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("name", name); row.put("category", h.get("category")); row.put("amc", sv(h.get("amc"))); row.put("nj", truthy(h.get("nj")));
            row.put("value", value); row.put("sharePct", pctOf(value, V));
            row.put("ter", ter); row.put("median", median);
            row.put("terExcess", ter != null && median != null ? round(ter - median, 2) : null);
            row.put("cagr1", dn(f.get("cagr1"))); row.put("cagr3", pc3 != null ? pc3 : dn(f.get("cagr3"))); row.put("cagr5", dn(f.get("cagr5")));
            row.put("gap", gap); row.put("lag", gap != null ? round(-gap, 1) : null);
            row.put("verdict", sv(p.get("verdict"))); row.put("benchmark", sv(p.get("benchmark"))); row.put("benchmarkCagr3", dn(p.get("benchmarkCagr3")));
            row.put("risk", sv(f.get("risk")));
            row.put("equity", h.get("equity") != null ? d(h.get("equity"), 0) : d(f.get("equity"), 0));
            row.put("regular", REGULAR.matcher(name).find()); row.put("idcw", IDCW.matcher(name).find());
            row.put("gainPct", invested != 0 ? round((value / invested - 1) * 100, 1) : 0.0);
            row.put("feeShare", ter != null && pc3 != null && pc3 + ter > 0 ? round(ter / (pc3 + ter) * 100) : null);
            row.put("terKnown", !Boolean.FALSE.equals(f.get("terKnown")));
            row.put("hasTop", !arr(f.get("top")).isEmpty());
            row.put("stale", truthy(p.get("stale")));
            funds.add(row);
        }

        // ---- overlap pairs
        List<Map<String, Object>> pairs = new ArrayList<>();
        if (data.apply("overlap") != null) for (Map<String, Object> p : maps(data.apply("overlap").get("pairs"))) {
            List<Object> common = arr(p.get("common"));
            List<String> c3 = new ArrayList<>();
            for (int i = 0; i < Math.min(3, common.size()); i++) c3.add(sv(common.get(i)));
            pairs.add(obj("a", p.get("a"), "b", p.get("b"), "pct", d(p.get("pct"), 0), "common", String.join(", ", c3)));
        }

        // ---- look-through
        Set<Object> seenFund = new HashSet<>();
        LinkedHashMap<String, List<String>> stockFunds = new LinkedHashMap<>();
        for (Map<String, Object> h : mfH) {
            if (!seenFund.add(h.get("id"))) continue;
            for (Object s : arr(fundCfg.apply(h.get("id")).get("top"))) stockFunds.computeIfAbsent(sv(s), k -> new ArrayList<>()).add(sv(h.get("name")));
        }
        List<Map<String, Object>> lookthrough = new ArrayList<>();
        stockFunds.forEach((name, fs) -> {
            if (fs.size() < 2) return;
            lookthrough.add(obj("name", name, "funds", (double) fs.size(),
                    "fundNames", String.join(", ", fs.subList(0, Math.min(3, fs.size()))) + (fs.size() > 3 ? " and others" : "")));
        });
        lookthrough.sort((x, y) -> Double.compare(d(y.get("funds"), 0), d(x.get("funds"), 0)));

        // ---- stocks, IPOs, gold
        List<Map<String, Object>> doubled = data.apply("concentration") != null ? maps(data.apply("concentration").get("doubled")) : List.of();
        List<Map<String, Object>> stocks = new ArrayList<>(), ipos = new ArrayList<>(), gold = new ArrayList<>();
        for (Map<String, Object> h : H) {
            String kind = sv(h.get("kind")), name = sv(h.get("name"));
            double inv = d(h.get("invested"), 0), val = d(h.get("value"), 0);
            double gainPct = inv != 0 ? round((val / inv - 1) * 100, 1) : 0;
            if ("stock".equals(kind)) {
                Map<String, Object> dd = find(doubled, x -> Objects.equals(x.get("name"), name));
                List<String> fl = new ArrayList<>();
                if (dd != null) for (Object x : arr(dd.get("funds"))) fl.add(sv(x));
                stocks.add(obj("name", name, "value", val, "sharePct", pctOf(val, V), "gainPct", gainPct,
                        "lossPct", inv != 0 && val < inv ? round((1 - val / inv) * 100, 1) : 0.0,
                        "inFunds", (double) (dd != null ? fl.size() : 0), "funds", String.join(", ", fl)));
            } else if ("ipo".equals(kind)) {
                ipos.add(obj("name", name, "value", val, "sharePct", pctOf(val, V), "gainPct", gainPct,
                        "lossPct", inv != 0 && val < inv ? round((1 - val / inv) * 100, 1) : 0.0));
            } else if ("gold".equals(kind)) {
                gold.add(obj("name", name, "value", val, "sharePct", pctOf(val, V), "physical", PHYSICAL.matcher(name).find()));
            }
        }

        // ---- FDs and bonds
        Map<String, Object> fiData = data.apply("fixedIncome");
        List<Map<String, Object>> fixed = new ArrayList<>();
        if (fiData != null) for (Map<String, Object> r : maps(fiData.get("rows"))) {
            boolean fd = "fd".equals(r.get("kind")), bank = "Bank".equals(r.get("rating"));
            double val = d(r.get("value"), 0);
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("name", r.get("name")); row.put("kind", r.get("kind")); row.put("value", val); row.put("sharePct", pctOf(val, V));
            row.put("rate", dn(r.get("rate"))); row.put("postTax", dn(r.get("postTax"))); row.put("real", dn(r.get("real")));
            row.put("rating", r.get("rating")); row.put("maturity", dn(r.get("maturity")));
            row.put("lowRating", truthy(r.get("lowRating"))); row.put("beyondGoal", truthy(r.get("beyondGoal")));
            row.put("corporate", fd && !bank); row.put("bank", fd && bank);
            fixed.add(row);
        }
        List<Map<String, Object>> banks = new ArrayList<>();
        if (fiData != null) for (Map<String, Object> u : maps(fiData.get("uninsured")))
            banks.add(obj("bank", u.get("bank"), "value", d(u.get("value"), 0), "uninsured", d(u.get("uninsured"), 0)));

        // ---- groupings
        Function<String, List<Map<String, Object>>> group = key -> {
            LinkedHashMap<String, Object[]> m = new LinkedHashMap<>(); // name -> {Set ids, double value}
            for (Map<String, Object> h : mfH) {
                String k = sv(h.get(key)); if (k.isEmpty()) k = "Unknown";
                Object[] g = m.computeIfAbsent(k, x -> new Object[]{new HashSet<>(), 0.0});
                ((Set<Object>) g[0]).add(h.get("id"));
                g[1] = (double) g[1] + d(h.get("value"), 0);
            }
            List<Map<String, Object>> out = new ArrayList<>();
            m.forEach((k, g) -> out.add(obj("name", k, "count", (double) ((Set<?>) g[0]).size(), "value", g[1], "sharePct", pctOf((double) g[1], V))));
            out.sort((x, y) -> Double.compare(d(y.get("sharePct"), 0), d(x.get("sharePct"), 0)));
            return out;
        };
        List<Map<String, Object>> amcs = group.apply("amc"), categories = group.apply("category");
        double mfValue = sum(mfH);
        for (Map<String, Object> g : amcs) g.put("ofFundsPct", mfValue != 0 ? round(d(g.get("value"), 0) / mfValue * 100, 1) : 0.0);

        List<Map<String, Object>> members = new ArrayList<>();
        for (Map<String, Object> m : maps(a.get("family")))
            members.add(obj("name", m.get("name"), "relation", m.get("relation"), "score", dn(m.get("score")), "status", m.get("status"), "njShare", dn(m.get("njShare"))));
        List<Map<String, Object>> byValue = new ArrayList<>(H);
        byValue.sort((x, y) -> Double.compare(d(y.get("value"), 0), d(x.get("value"), 0)));
        Map<String, Object> topH = byValue.isEmpty() ? null : byValue.get(0);
        Map<String, Object> al = data.apply("allocation") != null ? data.apply("allocation") : obj("equity", 0, "debt", 0, "recommendedEquity", 0);
        Map<String, Object> g = data.apply("goal") != null ? data.apply("goal") : obj("progress", 0, "extraSipNeeded", 0, "shortfall", 0, "expectedReturn", 0);
        Map<String, Object> tx = data.apply("tax") != null ? data.apply("tax") : Map.of();
        Map<String, Object> cd = data.apply("cost") != null ? data.apply("cost") : obj("weightedTER", 0, "extraPerYear", 0, "extraOver10y", 0);
        List<Map<String, Object>> trailing = filter(perf, p -> "trailing".equals(p.get("verdict")));
        List<Map<String, Object>> mix = maps(a.get("mix"));
        Function<String, Double> mixPct = k -> { Map<String, Object> m = find(mix, x -> k.equals(x.get("kind"))); return m != null ? d(m.get("share"), 0) : 0.0; };
        Map<String, Object> inv = map(a.get("investor")) != null ? map(a.get("investor")) : Map.of();
        Map<String, Object> goal = map(inv.get("goal")) != null ? map(inv.get("goal")) : Map.of();
        Map<String, Object> dataBlock = map(a.get("data"));
        Map<String, Object> ref = dataBlock != null && map(dataBlock.get("referenceRates")) != null ? map(dataBlock.get("referenceRates"))
                : map(cfg.get("referenceRates")) != null ? map(cfg.get("referenceRates")) : Map.of();
        List<Map<String, Object>> equityFunds = filter(funds, f -> d(f.get("equity"), 0) >= EQUITY_MF);
        double liquid = catPct.apply(List.of("Liquid", "Overnight")), arbitrage = catPct.apply(List.of("Arbitrage"));
        double bankFdPct = pctOf(sum(filter(fixed, r -> truthy(r.get("bank")))), V);
        Double fiReal = null;
        if (!fixed.isEmpty()) {
            double s = 0; for (Map<String, Object> r : fixed) s += d(r.get("real"), 0) * d(r.get("value"), 0);
            fiReal = round(s / Math.max(1, sum(fixed)), 2);
        }
        List<Double> scores = new ArrayList<>();
        for (Map<String, Object> m : members) scores.add(d(m.get("score"), 0));
        Double age = inv.get("age") != null && !"".equals(inv.get("age")) ? d(inv.get("age"), 0) : null;
        double equityPct = d(al.get("equity"), 0);
        String taxRegime = truthy(inv.get("taxRegime")) ? sv(inv.get("taxRegime")) : truthy(tx.get("regime")) ? sv(tx.get("regime")) : "new";
        double ageNum = d(inv.get("age"), 0);
        double veryHigh = sum(filter(mfH, h -> "Very High".equals(fundCfg.apply(h.get("id")).get("risk"))))
                + sum(filter(H, h -> "stock".equals(h.get("kind")) || "ipo".equals(h.get("kind"))));

        Map<String, Object> P = new LinkedHashMap<>();
        P.put("value", V); P.put("invested", d(totals.get("invested"), 0)); P.put("gainPct", d(totals.get("gainPct"), 0));
        P.put("holdingsCount", (double) H.size()); P.put("mfCount", (double) distinct(mfH, h -> h.get("id")));
        P.put("equityFundCount", (double) distinct(equityFunds, f -> f.get("name")));
        P.put("age", age); P.put("goalYears", goal.get("years") != null ? d(goal.get("years"), 0) : null);
        P.put("goalAmount", d(goal.get("amount"), 0)); P.put("goalName", (truthy(goal.get("name")) ? sv(goal.get("name")) : "goal").toLowerCase(Locale.ROOT));
        P.put("sip", d(inv.get("sip"), 0)); P.put("score", dn(a.get("score"))); P.put("njShare", d(a.get("njShare"), 0));
        P.put("status", sv(a.get("status"))); P.put("taxRegime", taxRegime);
        P.put("equityPct", equityPct); P.put("debtPct", d(al.get("debt"), 0)); P.put("recEquityPct", d(al.get("recommendedEquity"), 0));
        P.put("allocGapPct", round(equityPct - d(al.get("recommendedEquity"), 0), 1));
        P.put("ageEquityGap", ageNum != 0 ? round(equityPct - (100 - ageNum), 1) : null);
        P.put("goalProgress", d(g.get("progress"), 0)); P.put("extraSip", d(g.get("extraSipNeeded"), 0));
        P.put("shortfall", d(g.get("shortfall"), 0)); P.put("expectedReturn", d(g.get("expectedReturn"), 0));
        P.put("weightedTER", d(cd.get("weightedTER"), 0)); P.put("extraCostYear", d(cd.get("extraPerYear"), 0)); P.put("extraCost10y", d(cd.get("extraOver10y"), 0));
        Set<Object> overlapFunds = new HashSet<>();
        for (Map<String, Object> p : pairs) { overlapFunds.add(p.get("a")); overlapFunds.add(p.get("b")); }
        P.put("maxOverlap", pairs.isEmpty() ? 0.0 : d(pairs.get(0).get("pct"), 0)); P.put("overlapPairs", (double) pairs.size()); P.put("overlapFunds", (double) overlapFunds.size());
        P.put("perfCount", (double) perf.size()); P.put("trailingCount", (double) trailing.size()); P.put("trailingPct", pctOf(sum(trailing), V));
        P.put("missedGain", data.apply("performance") != null ? d(data.apply("performance").get("missedGain"), 0) : 0.0);
        P.put("mfPct", mixPct.apply("mf")); P.put("stockPct", mixPct.apply("stock")); P.put("ipoPct", mixPct.apply("ipo"));
        P.put("bondPct", mixPct.apply("bond")); P.put("fdPct", mixPct.apply("fd")); P.put("goldPct", mixPct.apply("gold"));
        P.put("fixedIncomePct", round(mixPct.apply("fd") + mixPct.apply("bond"), 1)); P.put("directEquityPct", round(mixPct.apply("stock") + mixPct.apply("ipo"), 1));
        P.put("largeCapCount", (double) catCount.apply(List.of("Large Cap"))); P.put("largeCapPct", catPct.apply(List.of("Large Cap")));
        P.put("midCapPct", catPct.apply(List.of("Mid Cap"))); P.put("smallCapPct", catPct.apply(List.of("Small Cap")));
        P.put("smallMidPct", catPct.apply(List.of("Small Cap", "Mid Cap"))); P.put("flexiCapPct", catPct.apply(List.of("Flexi Cap")));
        P.put("valuePct", catPct.apply(List.of("Value"))); P.put("thematicPct", catPct.apply(List.of("Thematic")));
        P.put("thematicCount", (double) catCount.apply(List.of("Thematic"))); P.put("indexPct", catPct.apply(List.of("Index")));
        P.put("indexCount", (double) catCount.apply(List.of("Index"))); P.put("elssPct", catPct.apply(List.of("ELSS")));
        P.put("elssCount", (double) catCount.apply(List.of("ELSS"))); P.put("hybridPct", catPct.apply(List.of("Balanced Advantage")));
        P.put("debtFundPct", pctOf(sum(filter(mfH, h -> "debt".equals(fundCfg.apply(h.get("id")).get("type")) && !"Arbitrage".equals(h.get("category")))), V));
        P.put("liquidPct", liquid); P.put("arbitragePct", arbitrage); P.put("liquidBufferPct", round(liquid + arbitrage + bankFdPct, 1)); P.put("bankFdPct", bankFdPct);
        double maxCat = 0; for (Map<String, Object> c : categories) maxCat = Math.max(maxCat, d(c.get("count"), 0));
        P.put("maxCategoryCount", maxCat);
        P.put("amcCount", (double) amcs.size()); P.put("maxAmcPct", amcs.isEmpty() ? 0.0 : d(amcs.get(0).get("ofFundsPct"), 0));
        P.put("maxAmcName", amcs.isEmpty() ? "" : sv(amcs.get(0).get("name")));
        P.put("maxHoldingPct", topH != null ? pctOf(d(topH.get("value"), 0), V) : 0.0); P.put("maxHoldingName", topH != null ? sv(topH.get("name")) : "");
        P.put("veryHighRiskPct", pctOf(veryHigh, V));
        P.put("lossCount", (double) filter(H, h -> d(h.get("value"), 0) < d(h.get("invested"), 0)).size());
        P.put("regularCount", (double) filter(funds, f -> truthy(f.get("regular"))).size()); P.put("idcwCount", (double) filter(funds, f -> truthy(f.get("idcw"))).size());
        P.put("stockCount", (double) stocks.size()); P.put("ipoCount", (double) ipos.size());
        P.put("ipoLoserCount", (double) filter(ipos, i -> d(i.get("lossPct"), 0) > 0).size()); P.put("doubledCount", (double) doubled.size());
        P.put("fixedCount", (double) fixed.size()); P.put("corpFdCount", (double) filter(fixed, r -> truthy(r.get("corporate"))).size());
        P.put("lowRatedCount", (double) filter(fixed, r -> truthy(r.get("lowRating"))).size()); P.put("fiRealAvg", fiReal);
        P.put("lookthroughMax", lookthrough.isEmpty() ? 0.0 : d(lookthrough.get(0).get("funds"), 0)); P.put("lookthroughName", lookthrough.isEmpty() ? "" : sv(lookthrough.get(0).get("name")));
        for (String[] k : new String[][]{{"harvest", "harvest"}, {"harvestSave", "harvestSave"}, {"lossSave", "lossSave"}, {"gap80C", "gap80C"}, {"save80C", "save80C"},
                {"switchTax", "switchTax"}, {"paybackMonths", "paybackMonths"}, {"ltcg", "ltcg"}, {"stcg", "stcg"}, {"taxSave", "totalSave"}})
            P.put(k[0], d(tx.get(k[1]), 0));
        P.put("taxSlab", tx.get("slab") != null ? d(tx.get("slab"), 0) : (truthy(ref.get("taxSlab")) ? d(ref.get("taxSlab"), 30) : 30.0));
        P.put("inflation", d(ref.get("inflation"), 0));
        P.put("njUnderperformerCount", (double) arr(a.get("njUnderperformers")).size());
        P.put("illustrative", dataBlock == null || !"live".equals(dataBlock.get("mode")));
        P.put("staleCount", (double) filter(perf, p -> truthy(p.get("stale"))).size());
        P.put("familyCount", (double) members.size());
        P.put("familyMinScore", scores.isEmpty() ? 0.0 : Collections.min(scores)); P.put("familyMaxScore", scores.isEmpty() ? 0.0 : Collections.max(scores));
        P.put("familySpread", scores.isEmpty() ? 0.0 : Collections.max(scores) - Collections.min(scores));

        Map<String, Object> lists = new LinkedHashMap<>();
        lists.put("funds", funds); lists.put("pairs", pairs); lists.put("lookthrough", lookthrough); lists.put("stocks", stocks); lists.put("ipos", ipos);
        lists.put("gold", gold); lists.put("fixed", fixed); lists.put("banks", banks); lists.put("amcs", amcs); lists.put("categories", categories); lists.put("members", members);
        return obj("P", P, "lists", lists);
    }

    // ------------------------------------------------------------------ conditions
    static boolean eq(Object x, Object y) {
        if (x instanceof Number a && y instanceof Number b) return a.doubleValue() == b.doubleValue();
        return Objects.equals(x, y);
    }

    static boolean test(Map<String, Object> ctx, List<Object> cond) {
        String field = sv(cond.get(0)), op = sv(cond.get(1));
        Object raw = cond.get(2);
        Object x = ctx.get(field);
        Object y = raw instanceof String s && s.startsWith("@") ? ctx.get(s.substring(1)) : raw;
        if (x == null || y == null) return false;
        if (op.equals("in") || op.equals("notin")) {
            if (!(y instanceof List<?> l)) return false;
            boolean has = false;
            for (Object o : l) if (eq(x, o)) { has = true; break; }
            return op.equals("in") == has;
        }
        if (op.equals("==")) return eq(x, y);
        if (op.equals("!=")) return !eq(x, y);
        if (!(x instanceof Number xn) || !(y instanceof Number yn)) return false;
        double a = xn.doubleValue(), b = yn.doubleValue();
        return switch (op) {
            case ">" -> a > b;
            case ">=" -> a >= b;
            case "<" -> a < b;
            case "<=" -> a <= b;
            default -> false;
        };
    }

    static String render(Object tpl, Map<String, Object> ctx) {
        Matcher m = PLACEHOLDER.matcher(sv(tpl));
        StringBuilder out = new StringBuilder();
        while (m.find()) {
            Object v = ctx.get(m.group(1));
            String rep;
            if (v == null) rep = m.group();
            else if ("inr".equals(m.group(2))) rep = fmt(d(v, 0));
            else if (v instanceof Number n) rep = str(n.doubleValue());
            else rep = v.toString();
            m.appendReplacement(out, Matcher.quoteReplacement(rep));
        }
        m.appendTail(out);
        return out.toString();
    }

    /** { version, total, triggered[], counts }, triggered sorted by severity then rulebook order. */
    public static Map<String, Object> evaluate(Map<String, Object> a, Map<String, Object> cfg) { return evaluate(a, cfg, book()); }

    @SuppressWarnings("unchecked")
    public static Map<String, Object> evaluate(Map<String, Object> a, Map<String, Object> cfg, Map<String, Object> book) {
        if (book == null || a == null || a.get("checks") == null)
            return obj("version", book != null ? book.get("version") : null, "total", 0, "triggered", new ArrayList<>(), "counts", new LinkedHashMap<>());
        Map<String, Object> c = context(a, cfg);
        Map<String, Object> P = map(c.get("P"));
        Map<String, Object> lists = map(c.get("lists"));
        List<Map<String, Object>> rules = maps(book.get("rules"));
        List<Object[]> out = new ArrayList<>(); // {order, map}
        for (int i = 0; i < rules.size(); i++) {
            Map<String, Object> r = rules.get(i);
            String scopeName = sv(r.get("scope"));
            List<Map<String, Object>> scope = new ArrayList<>();
            if (scopeName.isEmpty() || scopeName.equals("portfolio")) scope.add(null);
            else scope.addAll((List<Map<String, Object>>) (List<?>) arr(lists.get(scopeName)));
            List<Map<String, Object>> hits = new ArrayList<>();
            for (Map<String, Object> item : scope) {
                Map<String, Object> ctx = P;
                if (item != null) { ctx = new HashMap<>(P); ctx.putAll(item); }
                boolean ok = true;
                for (Object cond : arr(r.get("when"))) if (!test(ctx, (List<Object>) cond)) { ok = false; break; }
                if (ok) hits.add(ctx);
            }
            if (hits.isEmpty()) continue;
            List<String> parts = new ArrayList<>();
            for (int k = 0; k < Math.min(MAX_MATCHES, hits.size()); k++) parts.add(render(r.get("finding"), hits.get(k)));
            String finding = String.join(" ", parts) + (hits.size() > MAX_MATCHES ? " (+" + (hits.size() - MAX_MATCHES) + " more)" : "");
            Map<String, Object> t = new LinkedHashMap<>();
            t.put("id", r.get("id")); t.put("category", r.get("category")); t.put("check", r.get("check")); t.put("severity", r.get("severity"));
            t.put("title", r.get("title")); t.put("finding", finding); t.put("meaning", render(r.get("meaning"), hits.get(0)));
            t.put("action", render(r.get("action"), hits.get(0))); t.put("matches", hits.size());
            out.add(new Object[]{i, t});
        }
        out.sort((x, y) -> {
            int s = Integer.compare(SEV_ORDER.getOrDefault(sv(((Map<String, Object>) x[1]).get("severity")), 9), SEV_ORDER.getOrDefault(sv(((Map<String, Object>) y[1]).get("severity")), 9));
            return s != 0 ? s : Integer.compare((int) x[0], (int) y[0]);
        });
        List<Object> triggered = new ArrayList<>();
        Map<String, Object> counts = new LinkedHashMap<>();
        for (String s : List.of("high", "medium", "low", "info", "good")) counts.put(s, 0);
        for (Object[] o : out) {
            Map<String, Object> t = (Map<String, Object>) o[1];
            triggered.add(t);
            counts.computeIfPresent(sv(t.get("severity")), (k, v) -> (int) v + 1);
        }
        return obj("version", book.get("version"), "total", rules.size(), "triggered", triggered, "counts", counts);
    }

    /** The slice the model gets (same as XRayRules.forModel and rules_for_model in server.py). */
    public static Object forModel(Object rulesObj) {
        Map<String, Object> rules = map(rulesObj);
        if (rules == null || !(rules.get("triggered") instanceof List)) return rulesObj;
        List<Map<String, Object>> t = maps(rules.get("triggered"));
        List<Object> issues = new ArrayList<>(), good = new ArrayList<>();
        for (Map<String, Object> r : t) {
            String sev = sv(r.get("severity"));
            if (!sev.equals("good") && !sev.equals("info") && issues.size() < 12) {
                Map<String, Object> s = new LinkedHashMap<>();
                for (String k : List.of("id", "check", "severity", "title", "finding")) s.put(k, r.get(k));
                if (issues.size() < 6) s.put("meaning", r.get("meaning"));
                s.put("action", r.get("action"));
                issues.add(s);
            } else if (sev.equals("good") && good.size() < 3) {
                good.add(obj("id", r.get("id"), "check", r.get("check"), "finding", r.get("finding")));
            }
        }
        return obj("total", rules.get("total"), "counts", rules.get("counts"), "issues", issues, "strengths", good);
    }
}
