package com.njwealth.wealthgenix.market;

import com.njwealth.wealthgenix.config.XrayConfigService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

import static com.njwealth.wealthgenix.engine.Js.*;

/**
 * Current mutual fund data (port of web/marketdata.py): AMFI daily NAVs read
 * through the free mfapi.in API, from which trailing 1/3/5-year CAGR is
 * computed. The Nifty 50 benchmark comes from a Nifty 50 index fund's NAV.
 * Disabled with wealthgenix.live-data=false; the app then uses the
 * illustrative figures in the config.
 */
@Service
public class MarketDataService {
    private static final Logger log = LoggerFactory.getLogger(MarketDataService.class);
    static final Map<String, Object> SOURCE_AMFI = obj("name", "AMFI daily NAV (via mfapi.in)", "url", "https://www.amfiindia.com/net-asset-value");

    private final ObjectMapper mapper;
    private final XrayConfigService config;
    private final boolean enabled;
    private final String api;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
    private final Map<String, Object[]> cache = new ConcurrentHashMap<>();
    private static final long TTL_MS = 6 * 3600 * 1000L;

    public MarketDataService(ObjectMapper mapper, XrayConfigService config,
                             @Value("${wealthgenix.live-data:false}") boolean enabled,
                             @Value("${wealthgenix.mf-api:https://api.mfapi.in}") String api) {
        this.mapper = mapper;
        this.config = config;
        this.enabled = enabled;
        this.api = api.replaceAll("/+$", "");
    }

    public boolean enabled() { return enabled; }

    private Object get(String url) throws Exception {
        Object[] hit = cache.get(url);
        if (hit != null && System.currentTimeMillis() - (long) hit[0] < TTL_MS) return hit[1];
        HttpRequest req = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(15)).header("User-Agent", "nj-wealthgenix/1.0").build();
        HttpResponse<String> r = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (r.statusCode() != 200) throw new IllegalStateException("HTTP " + r.statusCode());
        Object data = mapper.readValue(r.body(), new TypeReference<Object>() {});
        cache.put(url, new Object[]{System.currentTimeMillis(), data});
        return data;
    }

    public List<Map<String, Object>> search(String q, int limit) throws Exception {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Object o : arr(get(api + "/mf/search?q=" + URLEncoder.encode(q, StandardCharsets.UTF_8)))) {
            Map<String, Object> r = map(o);
            String name = String.valueOf(r.get("schemeName"));
            if (Pattern.compile("(?i)idcw|dividend|bonus|segregated").matcher(name).find()) continue;
            out.add(obj("code", ((Number) r.get("schemeCode")).longValue(), "name", name));
        }
        out.sort(Comparator.<Map<String, Object>>comparingInt(r -> Pattern.compile("(?i)direct").matcher((String) r.get("name")).find() ? 0 : 1)
                .thenComparingInt(r -> ((String) r.get("name")).length()));
        return out.subList(0, Math.min(limit, out.size()));
    }

    Long resolve(String query) throws Exception {
        List<Map<String, Object>> rows = search(query, 40);
        List<String> words = Arrays.stream(query.toLowerCase(Locale.ROOT).split("\\W+")).filter(w -> !w.isEmpty() && !List.of("fund", "plan", "the").contains(w)).toList();
        List<Map<String, Object>> strict = rows.stream().filter(r -> words.stream().allMatch(w -> ((String) r.get("name")).toLowerCase(Locale.ROOT).contains(w))).toList();
        if (!strict.isEmpty()) rows = strict;
        for (Map<String, Object> r : rows) {
            String n = (String) r.get("name");
            if (Pattern.compile("(?i)direct").matcher(n).find() && Pattern.compile("(?i)growth").matcher(n).find()) return (Long) r.get("code");
        }
        return rows.isEmpty() ? null : (Long) rows.get(0).get("code");
    }

    static String categoryOf(String sebi) {
        String c = sebi == null ? "" : sebi.toLowerCase(Locale.ROOT);
        String[][] table = {{"elss", "ELSS"}, {"flexi", "Flexi Cap"}, {"large & mid", "Flexi Cap"}, {"multi cap", "Flexi Cap"}, {"large cap", "Large Cap"},
                {"mid cap", "Mid Cap"}, {"small cap", "Small Cap"}, {"value", "Value"}, {"contra", "Value"}, {"sectoral", "Thematic"}, {"thematic", "Thematic"},
                {"index", "Index"}, {"etf", "Index"}, {"balanced advantage", "Balanced Advantage"}, {"dynamic asset", "Balanced Advantage"},
                {"arbitrage", "Arbitrage"}, {"overnight", "Overnight"}, {"liquid", "Liquid"}, {"money market", "Liquid"}, {"corporate bond", "Corporate Bond"},
                {"debt", "Corporate Bond"}, {"hybrid", "Balanced Advantage"}, {"equity", "Flexi Cap"}};
        for (String[] r : table) if (c.contains(r[0])) return r[1];
        return "Flexi Cap";
    }

    /** NAV, returns and metadata for one AMFI scheme code. */
    public Map<String, Object> scheme(long code) throws Exception {
        Map<String, Object> raw = map(get(api + "/mf/" + code));
        Map<String, Object> meta = map(raw.get("meta"));
        DateTimeFormatter df = DateTimeFormatter.ofPattern("dd-MM-yyyy");
        TreeMap<LocalDate, Double> points = new TreeMap<>(Comparator.reverseOrder());
        for (Object o : arr(raw.get("data"))) {
            Map<String, Object> p = map(o);
            try { points.put(LocalDate.parse((String) p.get("date"), df), Double.parseDouble((String) p.get("nav"))); } catch (Exception ignored) {}
        }
        if (points.isEmpty()) throw new IllegalStateException("no NAV history for " + code);
        LocalDate lastD = points.firstKey();
        double lastV = points.get(lastD);
        java.util.function.DoubleFunction<Double> cagr = years -> {
            LocalDate target = lastD.minusDays(Math.round(365.25 * years));
            Map.Entry<LocalDate, Double> past = points.ceilingEntry(target); // reverse order: on or before target
            if (past == null || past.getValue() <= 0) return null;
            double span = ChronoUnit.DAYS.between(past.getKey(), lastD) / 365.25;
            return span > 0.5 ? round((Math.pow(lastV / past.getValue(), 1 / span) - 1) * 100, 1) : null;
        };
        String house = meta == null ? "" : String.valueOf(meta.get("fund_house"));
        return obj("code", code, "name", meta.get("scheme_name"), "fundHouse", house, "sebiCategory", meta.get("scheme_category"),
                "category", categoryOf((String) meta.get("scheme_category")), "nj", Arrays.asList(house.toLowerCase(Locale.ROOT).split("\\s+")).contains("nj"),
                "nav", lastV, "navDate", lastD.toString(), "stale", ChronoUnit.DAYS.between(lastD, LocalDate.now()) > 7,
                "cagr1", cagr.apply(1), "cagr3", cagr.apply(3), "cagr5", cagr.apply(5), "source", SOURCE_AMFI);
    }

    /** Merge live returns into a copy of the config every 6 hours (when enabled). */
    @Scheduled(initialDelay = 2_000, fixedDelay = 6 * 3600 * 1000L)
    @SuppressWarnings("unchecked")
    public void refresh() {
        if (!enabled) return;
        Map<String, Object> cfg = config.illustrative();
        int n = 0;
        List<String> dates = new ArrayList<>();
        for (Object o : arr(cfg.get("funds"))) {
            Map<String, Object> f = map(o);
            if (f.get("live") == null) continue;
            try {
                Long code = resolve((String) f.get("live"));
                if (code == null) continue;
                Map<String, Object> s = scheme(code);
                if (s.get("cagr3") == null) continue;
                f.put("illustrativeCagr3", f.get("cagr3"));
                f.put("cagr3", s.get("cagr3"));
                if (s.get("cagr5") != null) f.put("cagr5", s.get("cagr5"));
                f.putAll(obj("asOf", s.get("navDate"), "liveName", s.get("name"), "isLive", true, "stale", s.get("stale")));
                dates.add((String) s.get("navDate"));
                n++;
            } catch (Exception e) { log.info("live data for {} unavailable: {}", f.get("id"), e.toString()); }
        }
        List<Object> sources = new ArrayList<>();
        try {
            Map<String, Object> s = scheme(resolve(String.valueOf(cfg.get("benchmarkLive"))));
            if (s.get("cagr3") != null) {
                ((Map<String, Object>) cfg.get("benchmarks")).put("equity", obj("name", "Nifty 50", "cagr3", s.get("cagr3"), "asOf", s.get("navDate"), "isLive", true, "proxy", s.get("name")));
                sources.add(obj("name", "Nifty 50, via " + s.get("name") + " NAV (AMFI)", "url", "https://www.niftyindices.com/indices/equity/broad-based-indices/nifty--50", "asOf", s.get("navDate")));
                dates.add((String) s.get("navDate"));
                n++;
            }
        } catch (Exception e) { log.info("live benchmark unavailable: {}", e.toString()); }
        if (n == 0) return;
        String asOf = dates.stream().max(String::compareTo).orElse(null);
        Map<String, Object> amfi = new LinkedHashMap<>(SOURCE_AMFI);
        amfi.put("asOf", asOf);
        sources.add(0, amfi);
        sources.addAll(arr(cfg.get("referenceSources")));
        cfg.put("dataStatus", obj("mode", "live", "asOf", asOf, "sources", sources, "live", n));
        config.setLive(cfg);
        log.info("live market data merged for {} funds/benchmark, as of {}", n, asOf);
    }
}
