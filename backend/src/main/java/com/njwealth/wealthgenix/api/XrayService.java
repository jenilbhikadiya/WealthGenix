package com.njwealth.wealthgenix.api;

import com.njwealth.wealthgenix.ai.AiService;
import com.njwealth.wealthgenix.config.XrayConfigService;
import com.njwealth.wealthgenix.engine.Rulebook;
import com.njwealth.wealthgenix.engine.RulesEngine;
import com.njwealth.wealthgenix.leads.LeadService;
import com.njwealth.wealthgenix.narrative.Narrator;
import org.springframework.stereotype.Service;

import java.util.*;

import static com.njwealth.wealthgenix.engine.Js.*;

/** Runs an X-Ray: rules engine, then the AI explanation, then the partner to route to. */
@Service
public class XrayService {
    private final XrayConfigService config;
    private final AiService ai;
    private final LeadService leads;
    private final Narrator narrator;

    public XrayService(XrayConfigService config, AiService ai, LeadService leads, Narrator narrator) {
        this.narrator = narrator;
        this.config = config;
        this.ai = ai;
        this.leads = leads;
    }

    /** Config for one request, with any fund definitions the app sends back (from a statement upload). */
    @SuppressWarnings("unchecked")
    public Map<String, Object> cfg(boolean demo, List<Map<String, Object>> extraFunds) {
        Map<String, Object> cfg = config.config(demo);
        List<Object> funds = (List<Object>) cfg.get("funds");
        if (extraFunds != null) for (Map<String, Object> f : extraFunds) {
            if (f == null || f.get("id") == null) continue;
            if (funds.stream().noneMatch(o -> Objects.equals(map(o).get("id"), f.get("id")))) funds.add(f);
        }
        return cfg;
    }

    public Map<String, Object> analyse(Map<String, Object> input, Map<String, Object> cfg) {
        if (arr(input.get("holdings")).isEmpty()) throw new BadRequest("Add at least one holding");
        Map<String, Object> goal = map(input.get("goal"));
        if (goal == null || d(goal.get("amount"), 0) <= 0 || d(goal.get("years"), 0) <= 0) throw new BadRequest("Goal amount and years are required");
        Map<String, Object> a = RulesEngine.analyse(input, cfg);
        a.put("rules", Rulebook.evaluate(a, cfg)); // js/rulebook.js rules that fired; the AI explains them
        return a;
    }

    public Map<String, Object> run(Map<String, Object> input, Map<String, Object> cfg, String lang, boolean explain) {
        return run(input, cfg, lang, explain, false);
    }

    /** quickAi: write the report with the offline writer instead of waiting for the model
     *  (the app's "Show my report now" when the model is slow). */
    public Map<String, Object> run(Map<String, Object> input, Map<String, Object> cfg, String lang, boolean explain, boolean quickAi) {
        Map<String, Object> a = analyse(input, cfg);
        Map<String, Object> text = !explain ? null : quickAi ? ai.offline(a, lang) : ai.explain(a, lang);
        Map<String, Object> out = obj("analysis", a, "ai", text, "partner", partner(cfg, String.valueOf(input.get("city"))));
        if (explain) leads.countRun(d(map(a.get("totals")).get("value"), 0) * (1 - d(a.get("njShare"), 0) / 100));
        return out;
    }

    public Map<String, Object> partner(Map<String, Object> cfg, String city) {
        List<Object> ps = arr(cfg.get("partners"));
        for (Object o : ps) if (String.valueOf(map(o).get("city")).equalsIgnoreCase(city)) return map(o);
        return map(ps.get(0));
    }

    static String initials(String name) {
        StringBuilder b = new StringBuilder();
        for (String w : name.trim().split("\\s+")) if (!w.isEmpty()) b.append(w.charAt(0));
        return b.toString().substring(0, Math.min(2, b.length())).toUpperCase(Locale.ROOT);
    }

    public static class BadRequest extends RuntimeException { public BadRequest(String m) { super(m); } }
}
