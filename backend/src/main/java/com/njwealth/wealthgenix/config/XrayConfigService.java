package com.njwealth.wealthgenix.config;

import com.njwealth.wealthgenix.engine.Js;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.Map;

/**
 * The X-Ray configuration (fund universe, benchmarks, tax rules, partners,
 * samples). It is generated from web/js/config.js by
 * scripts/sync-from-web.mjs, so the website and the mobile app share one set
 * of figures. {@link #illustrative()} is the demo data; {@link #current()} is
 * the same data with live AMFI returns merged in when available.
 */
@Service
public class XrayConfigService {
    private final Map<String, Object> base;
    private volatile Map<String, Object> live;

    public XrayConfigService(ObjectMapper mapper) throws IOException {
        this.base = load(mapper);
        this.base.put("dataStatus", Js.obj("mode", "illustrative", "asOf", null, "sources", base.get("referenceSources"), "live", 0));
    }

    public static Map<String, Object> load(ObjectMapper mapper) throws IOException {
        try (InputStream in = new ClassPathResource("xray-config.json").getInputStream()) {
            return mapper.readValue(in, new TypeReference<Map<String, Object>>() {});
        }
    }

    /** A private copy of the illustrative config (safe to mutate per request). */
    public Map<String, Object> illustrative() { return Js.deepCopy(base); }

    /** A private copy of the config with live data if a refresh succeeded, else illustrative. */
    public Map<String, Object> current() { return Js.deepCopy(live != null ? live : base); }

    public Map<String, Object> config(boolean demo) { return demo ? illustrative() : current(); }

    public void setLive(Map<String, Object> cfg) { this.live = cfg; }

    public Map<String, Object> raw() { return base; }

    @SuppressWarnings("unchecked")
    public List<Map<String, Object>> samples() { return (List<Map<String, Object>>) base.get("samples"); }

    /** The mocked Account Aggregator response, shown as the user's own portfolio. */
    @SuppressWarnings("unchecked")
    public Map<String, Object> aaMock(String name) {
        Map<String, Object> m = Js.deepCopy((Map<String, Object>) base.get("aaMock"));
        m.put("id", "aa");
        m.put("name", name == null || name.isBlank() ? "Your portfolio" : name.trim());
        m.put("avatar", "AA");
        return m;
    }

    public Map<String, Object> sample(String id) {
        return samples().stream().filter(s -> id.equals(s.get("id"))).findFirst().map(Js::deepCopy).orElse(null);
    }
}
