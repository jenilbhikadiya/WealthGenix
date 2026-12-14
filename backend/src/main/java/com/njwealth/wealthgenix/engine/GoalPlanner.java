package com.njwealth.wealthgenix.engine;

import java.util.*;

import static com.njwealth.wealthgenix.engine.Js.*;

/**
 * Goal-based investing: a port of goalPlan in web/js/engine.js. For one goal it
 * works out the cost by then, the monthly SIP that gets there, and an asset mix
 * and fund categories that suit the horizon and risk appetite. Numbers only:
 * schemes per category come from a live AMFI ranking, never NJ's own schemes
 * or the illustrative funds in the config.
 */
public final class GoalPlanner {
    private GoalPlanner() {}

    public static final Map<String, Double> GOAL_INFLATION = Map.of("education", 10.0, "retirement", 6.0, "house", 7.0, "car", 5.0,
            "wedding", 7.0, "emergency", 6.0, "travel", 6.0, "other", 6.0);

    private static final Map<String, String> WHY = Map.of(
            "Liquid", "Money you need within a year: steady, can be withdrawn in a day.",
            "Arbitrage", "Low-risk returns for 1 to 3 years, taxed like equity.",
            "Corporate Bond", "The stable part of the plan: high-quality bonds that cushion market falls.",
            "Index", "Low-cost core that tracks the Nifty 50.",
            "Large Cap", "India's 100 biggest companies: steadier growth.",
            "Flexi Cap", "The manager can move between large, mid and small companies.",
            "Mid Cap", "Faster growth for long goals, with bigger swings.",
            "Small Cap", "The highest growth and the biggest falls; only for a small slice.");

    /** Equity share by horizon and risk appetite (low, moderate, high). */
    static double goalEquity(int years, String risk) {
        int col = switch (risk) { case "low" -> 0; case "high" -> 2; default -> 1; };
        double[][] rows = { {0, 0, 0}, {0, .15, .3}, {.25, .4, .55}, {.4, .6, .7}, {.5, .7, .85} };
        int r = years <= 1 ? 0 : years <= 3 ? 1 : years <= 5 ? 2 : years <= 7 ? 3 : 4;
        return rows[r][col];
    }

    /** Monthly SIP rising by stepUp% each year, plus a lump sum, at rate% a year. */
    static double goalFV(double lump, double sip, double rate, int years, double stepUp) {
        double m = rate / 100 / 12, v = lump, s = sip;
        long n = Math.round(years * 12.0);
        for (int i = 0; i < n; i++) {
            if (i > 0 && i % 12 == 0) s *= 1 + stepUp / 100;
            v = (v + s) * (1 + m);
        }
        return v;
    }

    private static List<Object[]> pairs(Object... kv) {
        List<Object[]> out = new ArrayList<>();
        for (int i = 0; i < kv.length; i += 2) out.add(new Object[]{kv[i], kv[i + 1]});
        return out;
    }

    private static double num0(Object o) {
        double v = d(o, 0);
        return Double.isNaN(v) ? 0 : v;
    }

    public static Map<String, Object> plan(Map<String, Object> g, Map<String, Object> cfg) {
        int years = (int) clamp(round(d(g.get("years"), 0) == 0 ? 1 : d(g.get("years"), 1)), 1, 40);
        String risk = s(g.get("risk"));
        if (!List.of("low", "moderate", "high").contains(risk)) risk = "moderate";
        String type = truthy(g.get("type")) ? s(g.get("type")) : "other";
        double stepUp = clamp(num0(g.get("stepUp")), 0, 25), saved = Math.max(0, num0(g.get("saved"))), sip = Math.max(0, num0(g.get("sip")));
        double cost = Math.max(0, num0(g.get("cost")));
        Object inf = g.get("inflation");
        double inflation = inf == null || "".equals(inf) ? GOAL_INFLATION.getOrDefault(type, 6.0) : clamp(num0(inf), 0, 15);
        double target = cost * Math.pow(1 + inflation / 100, years);
        double eq = "emergency".equals(type) ? 0 : goalEquity(years, risk);
        Map<String, Object> er = map(cfg.get("expectedReturn"));
        double erEq = er == null ? 12 : d(er.get("equity"), 12), erDebt = er == null ? 7 : d(er.get("debt"), 7);
        double rate = eq * erEq + (1 - eq) * erDebt;
        double savedFV = saved * Math.pow(1 + rate / 100, years);
        double perRupee = goalFV(0, 1, rate, years, stepUp);
        double needSip = Math.max(0, Math.ceil((target - savedFV) / perRupee / 100) * 100);
        double projected = goalFV(saved, sip, rate, years, stepUp);
        double progress = target != 0 ? projected / target : 1;
        Integer yearsNeeded = null;
        if (progress < 1 && sip > 0) {
            for (int y = years + 1; y <= 40; y++) {
                double t = cost * Math.pow(1 + inflation / 100, y);
                if (goalFV(saved, sip, rate, y, stepUp) >= t) { yearsNeeded = y; break; }
            }
        }
        List<Object[]> debt = years <= 1 || "emergency".equals(type) ? pairs("Liquid", 1.0)
                : years <= 3 ? pairs("Arbitrage", .5, "Corporate Bond", .5) : pairs("Corporate Bond", 1.0);
        List<Object[]> equity = years <= 5 ? pairs("Index", .5, "Large Cap", .5)
                : years <= 7 ? pairs("Index", .35, "Large Cap", .3, "Flexi Cap", .35)
                : "low".equals(risk) ? pairs("Index", .4, "Large Cap", .3, "Flexi Cap", .3)
                : "high".equals(risk) ? pairs("Index", .2, "Flexi Cap", .35, "Mid Cap", .3, "Small Cap", .15)
                : pairs("Index", .3, "Flexi Cap", .4, "Mid Cap", .3);
        double plan = sip != 0 ? sip : needSip;
        List<Map<String, Object>> mix = new ArrayList<>();
        List<Object[]> parts = new ArrayList<>();
        for (Object[] e : equity) parts.add(new Object[]{e[0], (double) e[1] * eq, "equity"});
        for (Object[] e : debt) parts.add(new Object[]{e[0], (double) e[1] * (1 - eq), "debt"});
        for (Object[] p : parts) {
            double w = (double) p[1];
            if (w <= 0.001) continue;
            mix.add(obj("category", p[0], "asset", p[2], "weight", num(round(w * 100)), "sip", num(round(plan * w / 100) * 100), "why", WHY.get((String) p[0])));
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("type", type); out.put("years", years); out.put("risk", risk); out.put("inflation", num(inflation)); out.put("stepUp", num(stepUp));
        out.put("saved", num(saved)); out.put("sip", num(sip)); out.put("cost", num(cost));
        out.put("target", num(round(target))); out.put("expectedReturn", num(round(rate, 1)));
        out.put("equity", num(round(eq * 100))); out.put("debt", num(round((1 - eq) * 100)));
        out.put("needSip", num(needSip)); out.put("projected", num(round(projected))); out.put("progress", num(round(progress * 100)));
        out.put("shortfall", num(round(Math.max(0, target - projected)))); out.put("onTrack", progress >= 1);
        out.put("yearsNeeded", yearsNeeded); out.put("extraSip", num(Math.max(0, needSip - sip))); out.put("mix", mix);
        out.put("rankPeriod", years > 5 ? 5 : 3);
        return out;
    }
}
