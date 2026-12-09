package com.njwealth.wealthgenix.statements;

import com.njwealth.wealthgenix.market.MarketDataService;
import org.springframework.stereotype.Component;

import java.util.*;
import java.util.regex.Pattern;

import static com.njwealth.wealthgenix.engine.Js.*;

/**
 * Maps holdings read from a statement to funds the rules engine knows
 * (port of resolve() in web/js/cas.js). Unknown schemes are looked up live
 * when market data is on, otherwise estimated from the statement itself.
 * New fund definitions are returned so the app can send them back with the
 * portfolio (the API is stateless).
 */
@Component
public class HoldingResolver {
    static final List<Map.Entry<Pattern, String>> CATS = List.of(
            Map.entry(p("arbitrage"), "Arbitrage"), Map.entry(p("overnight"), "Overnight"), Map.entry(p("liquid"), "Liquid"),
            Map.entry(p("balanced advantage|dynamic asset"), "Balanced Advantage"), Map.entry(p("elss|tax ?saver"), "ELSS"),
            Map.entry(p("index|nifty|sensex|etf"), "Index"), Map.entry(p("small ?cap"), "Small Cap"), Map.entry(p("mid ?cap"), "Mid Cap"),
            Map.entry(p("flexi ?cap|multi ?cap"), "Flexi Cap"), Map.entry(p("value|contra"), "Value"), Map.entry(p("large ?cap|bluechip|top 100"), "Large Cap"),
            Map.entry(p("bond|debt|gilt|income|credit"), "Corporate Bond"), Map.entry(p("infra|thematic|sector|banking|pharma|technology|consumption"), "Thematic"));
    static final Map<String, Double> EQ = Map.of("Arbitrage", 0.0, "Overnight", 0.0, "Liquid", 0.0, "Corporate Bond", 0.0, "Balanced Advantage", 0.6, "Index", 1.0);

    private static Pattern p(String re) { return Pattern.compile(re, Pattern.CASE_INSENSITIVE); }

    private final MarketDataService market;

    public HoldingResolver(MarketDataService market) { this.market = market; }

    static String guessCategory(String n) {
        return CATS.stream().filter(e -> e.getKey().matcher(n).find()).map(Map.Entry::getValue).findFirst().orElse("Flexi Cap");
    }

    static String type(String c) {
        return List.of("Arbitrage", "Overnight", "Liquid", "Corporate Bond").contains(c) ? "debt" : c.equals("Balanced Advantage") ? "hybrid" : "equity";
    }

    static String norm(String s) {
        return s.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9 ]", " ")
                .replaceAll("\\b(fund|plan|direct|regular|growth|option|scheme|the)\\b", " ").replaceAll("\\s+", " ").trim();
    }

    /** Returns { holdings: [form-shaped holdings with display name], funds: [new fund definitions] }. */
    @SuppressWarnings("unchecked")
    public Map<String, Object> resolve(List<Map<String, Object>> raw, Map<String, Object> cfg) {
        String njArn = String.valueOf(cfg.getOrDefault("njArn", "")).toUpperCase(Locale.ROOT);
        List<Object> funds = (List<Object>) cfg.get("funds");
        Map<String, Double> categoryTER = (Map<String, Double>) (Map<?, ?>) cfg.get("categoryTER");
        List<Map<String, Object>> out = new ArrayList<>();
        List<Map<String, Object>> added = new ArrayList<>();
        for (Map<String, Object> h : raw) {
            String rawName = (String) h.get("raw");
            boolean viaNJ = !njArn.isEmpty() && truthy(h.get("advisor")) && String.valueOf(h.get("advisor")).toUpperCase(Locale.ROOT).equals(njArn);
            String kind = (String) h.get("kind");
            if (!"mf".equals(kind)) {
                Map<String, Object> x = obj("kind", kind, "name", rawName, "issuer", rawName, "invested", h.get("invested"), "value", h.get("value"),
                        "years", h.get("years"), "viaNJ", viaNJ, "nj", viaNJ);
                for (String k : List.of("rate", "rating", "maturity")) if (h.containsKey(k)) x.put(k, h.get(k));
                out.add(x);
                continue;
            }
            String n = norm(rawName);
            Map<String, Object> f = null;
            for (Object o : funds) { Map<String, Object> c = map(o); if (norm(String.valueOf(c.get("name"))).equals(n)) { f = c; break; } }
            if (f == null) for (Object o : funds) {
                Map<String, Object> c = map(o);
                String cn = norm(String.valueOf(c.get("name")));
                if (n.contains(cn) || cn.contains(n)) { f = c; break; }
            }
            if (f == null && market.enabled()) {
                try {
                    List<Map<String, Object>> rows = market.search(rawName, 12);
                    Map<String, Object> pick = rows.stream().filter(r -> p("direct").matcher((String) r.get("name")).find() && p("growth").matcher((String) r.get("name")).find())
                            .findFirst().orElse(rows.isEmpty() ? null : rows.get(0));
                    if (pick != null) {
                        Map<String, Object> s = market.scheme((Long) pick.get("code"));
                        String cat = (String) s.get("category");
                        f = obj("id", "amfi-" + pick.get("code"), "name", s.get("name"), "amc", s.get("fundHouse"), "nj", s.get("nj"), "category", cat, "type", type(cat),
                                "equity", EQ.getOrDefault(cat, 0.9), "ter", categoryTER.getOrDefault(cat, 1.0), "terKnown", false,
                                "cagr3", s.get("cagr3") != null ? s.get("cagr3") : s.get("cagr1") != null ? s.get("cagr1") : 0.0, "cagr5", s.get("cagr5"),
                                "risk", "", "top", List.of(), "isLive", true, "asOf", s.get("navDate"), "stale", s.get("stale"), "amfiCode", pick.get("code"));
                    }
                } catch (Exception ignored) { /* fall through to an estimate */ }
            }
            if (f == null) {
                String category = guessCategory(rawName);
                double yrs = d(h.get("years"), 3), inv = d(h.get("invested"), 0), val = d(h.get("value"), 0);
                double own = yrs >= 1 && inv != 0 ? (Math.pow(val / inv, 1 / yrs) - 1) * 100 : 0;
                f = obj("id", "cas-" + h.get("isin"), "name", rawName, "amc", rawName.split(" ")[0] + " MF", "nj", Pattern.compile("(?i)^nj\\b").matcher(rawName).find(),
                        "category", category, "type", type(category), "equity", EQ.getOrDefault(category, 0.96), "ter", categoryTER.getOrDefault(category, 1.0),
                        "terKnown", false, "cagr3", Math.round(own * 10) / 10.0, "cagr5", null, "risk", "", "top", List.of(), "fromCas", true);
            }
            final Map<String, Object> ff = f;
            if (funds.stream().noneMatch(o -> Objects.equals(map(o).get("id"), ff.get("id")))) { funds.add(f); added.add(f); }
            out.add(obj("kind", "mf", "fund", f.get("id"), "name", f.get("name"), "invested", h.get("invested"), "value", h.get("value"), "years", h.get("years"),
                    "viaNJ", viaNJ, "nj", truthy(f.get("nj")) || viaNJ));
        }
        return obj("holdings", out, "funds", added);
    }
}
