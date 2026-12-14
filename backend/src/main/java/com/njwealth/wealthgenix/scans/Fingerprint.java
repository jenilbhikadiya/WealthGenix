package com.njwealth.wealthgenix.scans;

import com.njwealth.wealthgenix.account.AuthService;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

/**
 * A stable SHA-256 of a portfolio input, so the same portfolio is recognised
 * whichever way it arrived (Account Aggregator, CAS upload, typed in) and in
 * whatever order its holdings are listed. Normalising: object keys sorted,
 * lists sorted, text trimmed and lower-cased, numbers rounded to 2 decimals,
 * empty values and display-only fields (name, avatar, id) dropped: a new
 * name on the same holdings is not a new portfolio.
 */
public final class Fingerprint {
    private static final Set<String> IGNORED = Set.of("avatar", "id", "name", "tagline", "sampleLabel");

    private Fingerprint() {}

    public static String of(Map<String, Object> input) {
        return AuthService.sha256(canonical(input, true));
    }

    static String canonical(Object o, boolean top) {
        if (o == null) return "";
        if (o instanceof Map<?, ?> m) {
            TreeMap<String, String> parts = new TreeMap<>();
            for (Map.Entry<?, ?> e : m.entrySet()) {
                String k = String.valueOf(e.getKey());
                if (k.startsWith("_") || (top && IGNORED.contains(k))) continue;
                String v = canonical(e.getValue(), false);
                if (!v.isEmpty()) parts.put(k, v);
            }
            StringBuilder sb = new StringBuilder("{");
            parts.forEach((k, v) -> sb.append(quote(k)).append(':').append(v).append(','));
            return sb.append('}').toString();
        }
        if (o instanceof Collection<?> c) {
            List<String> items = new ArrayList<>();
            for (Object x : c) {
                String v = canonical(x, false);
                if (!v.isEmpty()) items.add(v);
            }
            Collections.sort(items);
            return "[" + String.join(",", items) + "]";
        }
        if (o instanceof Number n) {
            BigDecimal d = new BigDecimal(n.toString()).setScale(2, RoundingMode.HALF_UP).stripTrailingZeros();
            return d.signum() == 0 ? "0" : d.toPlainString();
        }
        if (o instanceof Boolean b) return b.toString();
        String s = String.valueOf(o).trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
        if (s.isEmpty()) return "";
        // numbers typed as text ("200000") match numbers
        if (s.matches("-?\\d+(\\.\\d+)?")) return canonical(new BigDecimal(s), false);
        return quote(s);
    }

    private static String quote(String s) {
        return '"' + s.replace("\\", "\\\\").replace("\"", "\\\"") + '"';
    }
}
