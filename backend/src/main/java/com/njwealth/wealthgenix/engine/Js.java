package com.njwealth.wealthgenix.engine;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

/**
 * Small helpers that reproduce the JavaScript semantics the web rules engine
 * relies on (rounding, number-to-text, Indian number format), so the Java and
 * web engines produce the same numbers and the same sentences.
 */
public final class Js {
    private Js() {}

    /** JavaScript Math.round: half rounds toward +infinity. */
    public static double round(double n) { return Math.floor(n + 0.5); }

    /** round(n, d) from engine.js: Math.round(n * 10^d) / 10^d. */
    public static double round(double n, int d) {
        double p = Math.pow(10, d);
        return Math.floor(n * p + 0.5) / p;
    }

    public static double clamp(double n, double a, double b) { return Math.max(a, Math.min(b, n)); }

    /** Number as JavaScript prints it in a template string. */
    public static String str(double n) {
        if (Double.isNaN(n)) return "NaN";
        if (n == Math.rint(n) && Math.abs(n) < 1e15) return Long.toString((long) n);
        return Double.toString(n);
    }

    /** Number for JSON output: whole numbers become longs (54 rather than 54.0). */
    public static Object num(double n) {
        if (n == Math.rint(n) && Math.abs(n) < 1e15 && !(n == 0 && 1 / n < 0)) return (long) n;
        if (n == 0) return 0L;
        return n;
    }

    /** engine.js fmt(): ₹ amounts in lakh / crore, otherwise en-IN grouping. */
    public static String fmt(double n) {
        long v = (long) round(n);
        if (Math.abs(v) >= 1e7) return fixed2(v / 1e7) + " Cr";
        if (Math.abs(v) >= 1e5) return fixed2(v / 1e5) + " L";
        return group(v);
    }

    private static String fixed2(double x) {
        String s = new BigDecimal(x).setScale(2, RoundingMode.HALF_UP).toPlainString();
        // JS: .toFixed(2).replace(/\.?0+$/, "")
        if (s.contains(".")) s = s.replaceAll("\\.?0+$", "");
        return s;
    }

    /** Indian digit grouping: 12,34,567. */
    public static String group(long v) {
        String sign = v < 0 ? "-" : "";
        String d = Long.toString(Math.abs(v));
        if (d.length() <= 3) return sign + d;
        String last3 = d.substring(d.length() - 3);
        String rest = d.substring(0, d.length() - 3);
        StringBuilder sb = new StringBuilder();
        while (rest.length() > 2) {
            sb.insert(0, "," + rest.substring(rest.length() - 2));
            rest = rest.substring(0, rest.length() - 2);
        }
        sb.insert(0, rest);
        return sign + sb + "," + last3;
    }

    // ------------------------------------------------------------ JSON-ish maps
    @SafeVarargs
    public static <T> List<T> list(T... xs) { return new ArrayList<>(Arrays.asList(xs)); }

    /** Ordered map from key/value pairs; null values are kept (JSON null). */
    public static Map<String, Object> obj(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    @SuppressWarnings("unchecked")
    public static Map<String, Object> map(Object o) { return o instanceof Map ? (Map<String, Object>) o : null; }

    @SuppressWarnings("unchecked")
    public static List<Object> arr(Object o) { return o instanceof List ? (List<Object>) o : List.of(); }

    /** JS-style truthy number read: null, missing, NaN or non-numbers give the fallback. */
    public static double d(Object o, double fallback) {
        if (o instanceof Number n) return n.doubleValue();
        if (o instanceof String s && !s.isBlank()) {
            try { return Double.parseDouble(s.trim()); } catch (NumberFormatException e) { return fallback; }
        }
        if (o instanceof Boolean b) return b ? 1 : 0;
        return fallback;
    }

    /** `x || fallback` for numbers: 0, null and NaN fall back. */
    public static double or(Object o, double fallback) {
        double v = d(o, Double.NaN);
        return Double.isNaN(v) || v == 0 ? fallback : v;
    }

    public static String s(Object o) { return o == null ? null : o.toString(); }

    public static boolean truthy(Object o) {
        if (o == null) return false;
        if (o instanceof Boolean b) return b;
        if (o instanceof Number n) return n.doubleValue() != 0 && !Double.isNaN(n.doubleValue());
        if (o instanceof String s) return !s.isEmpty();
        return true;
    }

    /** Deep copy of a JSON-like tree (maps, lists, scalars). */
    @SuppressWarnings("unchecked")
    public static <T> T deepCopy(T o) {
        if (o instanceof Map<?, ?> m) {
            Map<String, Object> c = new LinkedHashMap<>();
            m.forEach((k, v) -> c.put((String) k, deepCopy(v)));
            return (T) c;
        }
        if (o instanceof List<?> l) {
            List<Object> c = new ArrayList<>();
            l.forEach(v -> c.add(deepCopy(v)));
            return (T) c;
        }
        return o;
    }
}
