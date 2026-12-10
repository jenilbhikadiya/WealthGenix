package com.njwealth.wealthgenix.api;

import com.njwealth.wealthgenix.ai.AiService;
import com.njwealth.wealthgenix.config.XrayConfigService;
import com.njwealth.wealthgenix.engine.RulesEngine;
import com.njwealth.wealthgenix.leads.LeadService;
import com.njwealth.wealthgenix.market.MarketDataService;
import com.njwealth.wealthgenix.statements.HoldingResolver;
import com.njwealth.wealthgenix.statements.StatementService;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.*;

import static com.njwealth.wealthgenix.engine.Js.*;

/**
 * REST API for the NJ WealthGenix mobile app. All endpoints are under
 * /api/v1. Requests take "lang" (en | hi | gu) for AI text and "demo"
 * (true = illustrative figures, false = live AMFI data when enabled).
 */
@RestController
@RequestMapping("/api/v1")
public class XrayController {
    private final XrayConfigService config;
    private final XrayService xray;
    private final AiService ai;
    private final StatementService statements;
    private final HoldingResolver resolver;
    private final LeadService leads;
    private final MarketDataService market;

    public XrayController(XrayConfigService config, XrayService xray, AiService ai, StatementService statements,
                          HoldingResolver resolver, LeadService leads, MarketDataService market) {
        this.config = config;
        this.xray = xray;
        this.ai = ai;
        this.statements = statements;
        this.resolver = resolver;
        this.leads = leads;
        this.market = market;
    }

    @GetMapping("/health")
    public Map<String, Object> health() {
        return obj("ok", true, "ai", ai.live(), "model", ai.model(), "liveData", market.enabled(),
                "dataMode", map(config.current().get("dataStatus")).get("mode"));
    }

    /** Everything the app needs to draw its forms: funds, samples (with their scores), partners, business funnel. */
    @GetMapping("/bootstrap")
    public Map<String, Object> bootstrap(@RequestParam(defaultValue = "true") boolean demo) {
        Map<String, Object> cfg = config.config(demo);
        List<Map<String, Object>> samples = new ArrayList<>();
        for (Object o : arr(cfg.get("samples"))) {
            Map<String, Object> s = deepCopy(map(o));
            Map<String, Object> a = RulesEngine.analyse(deepCopy(s), cfg);
            s.put("score", a.get("score"));
            s.put("grade", a.get("grade"));
            s.put("value", map(a.get("totals")).get("value"));
            s.put("status", a.get("status"));
            samples.add(s);
        }
        List<Map<String, Object>> funds = new ArrayList<>();
        for (Object o : arr(cfg.get("funds"))) {
            Map<String, Object> f = map(o);
            funds.add(obj("id", f.get("id"), "name", f.get("name"), "amc", f.get("amc"), "nj", f.get("nj"), "category", f.get("category"),
                    "type", f.get("type"), "cagr3", f.get("cagr3"), "cagr5", f.get("cagr5"), "ter", f.get("ter"), "risk", f.get("risk"), "isLive", f.get("isLive")));
        }
        return obj("brand", cfg.get("brand"), "appLinks", cfg.get("appLinks"), "funds", funds, "samples", samples,
                "partners", cfg.get("partners"), "business", cfg.get("business"), "benchmarks", cfg.get("benchmarks"),
                "tax", cfg.get("tax"), "referenceRates", cfg.get("referenceRates"), "dataStatus", cfg.get("dataStatus"),
                "ai", obj("live", ai.live(), "model", ai.model()));
    }

    /** Run an X-Ray. Body: { input, lang?, demo?, explain?, quickAi?, funds? } or { sampleId, ... }.
     *  quickAi: true skips the model and uses the offline writer (when the model is slow). */
    @PostMapping("/xray")
    @SuppressWarnings("unchecked")
    public Map<String, Object> xray(@RequestBody Map<String, Object> body) {
        Map<String, Object> input = body.get("sampleId") != null ? config.sample(String.valueOf(body.get("sampleId"))) : map(body.get("input"));
        if (input == null) throw new XrayService.BadRequest("input or sampleId is required");
        Map<String, Object> cfg = xray.cfg(demo(body), (List<Map<String, Object>>) (List<?>) arr(body.get("funds")));
        Map<String, Object> out = xray.run(input, cfg, lang(body), !Boolean.FALSE.equals(body.get("explain")), Boolean.TRUE.equals(body.get("quickAi")));
        out.put("input", input);
        return out;
    }

    /** Family X-Ray. Body: { members: [{ sampleId | input, relation }], lang?, demo?, quickAi? }. */
    @PostMapping("/xray/family")
    @SuppressWarnings("unchecked")
    public Map<String, Object> family(@RequestBody Map<String, Object> body) {
        List<Map<String, Object>> members = (List<Map<String, Object>>) (List<?>) arr(body.get("members"));
        return xray.family(members, xray.cfg(demo(body), (List<Map<String, Object>>) (List<?>) arr(body.get("funds"))), lang(body), Boolean.TRUE.equals(body.get("quickAi")));
    }

    /** Chat with the AI analyst about an analysis. Body: { analysis, messages: [{role, content}], lang? }. */
    @PostMapping("/chat")
    @SuppressWarnings("unchecked")
    public Map<String, Object> chat(@RequestBody Map<String, Object> body) {
        Map<String, Object> analysis = map(body.get("analysis"));
        if (analysis == null) throw new XrayService.BadRequest("analysis is required");
        return ai.chat(analysis, (List<Map<String, Object>>) (List<?>) arr(body.get("messages")), lang(body));
    }

    /** Upload PDFs and/or .zip files. Every document is validated; rejected ones get AI guidance. */
    @PostMapping(value = "/statements", consumes = "multipart/form-data")
    public Map<String, Object> upload(@RequestParam("files") List<MultipartFile> files,
                                      @RequestParam(defaultValue = "") String password,
                                      @RequestParam(defaultValue = "en") String lang,
                                      @RequestParam(defaultValue = "true") boolean demo) throws IOException {
        if (files.isEmpty()) throw new XrayService.BadRequest("Choose your statement PDF or .zip first");
        List<StatementService.Upload> ups = new ArrayList<>();
        for (MultipartFile f : files) ups.add(new StatementService.Upload(Objects.requireNonNullElse(f.getOriginalFilename(), "upload"), f.getBytes()));
        return read(ups, password, lang, demo);
    }

    /** Run one of the bundled sample uploads: cas (valid CAS, password ABCDE1234F), mixed (zip), invalid (not a statement). */
    @PostMapping("/statements/sample/{name}")
    public Map<String, Object> sample(@PathVariable String name, @RequestParam(defaultValue = "en") String lang,
                                      @RequestParam(defaultValue = "true") boolean demo) throws IOException {
        String file = switch (name) {
            case "cas" -> "sample-cas.pdf";
            case "mixed" -> "statements-mixed.zip";
            case "invalid" -> "not-a-statement.pdf";
            default -> throw new XrayService.BadRequest("unknown sample");
        };
        byte[] data = new ClassPathResource("samples/" + file).getInputStream().readAllBytes();
        return read(List.of(new StatementService.Upload(file, data)), "ABCDE1234F", lang, demo);
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> read(List<StatementService.Upload> ups, String password, String lang, boolean demo) {
        Map<String, Object> res = statements.readMany(ups, password);
        Map<String, Object> cfg = xray.cfg(demo, null);
        Map<String, Object> resolved = resolver.resolve((List<Map<String, Object>>) res.get("holdings"), cfg);
        res.put("holdings", resolved.get("holdings"));
        res.put("funds", resolved.get("funds"));
        res.put("totalValue", arr(resolved.get("holdings")).stream().mapToDouble(h -> d(map(h).get("value"), 0)).sum());
        List<Map<String, Object>> rejected = ((List<Map<String, Object>>) res.get("docs")).stream().filter(d -> "rejected".equals(d.get("status"))).toList();
        boolean locked = ((List<Map<String, Object>>) res.get("docs")).stream().anyMatch(d -> String.valueOf(d.get("status")).contains("password"));
        boolean none = arr(res.get("holdings")).isEmpty();
        if (!rejected.isEmpty() || (none && !locked)) res.put("help", ai.docHelp(rejected, lang));
        return res;
    }

    /** Explain rejected documents. Body: { docs: [{ name, kind, found, missing }], lang? }. */
    @PostMapping("/doccheck")
    @SuppressWarnings("unchecked")
    public Map<String, Object> doccheck(@RequestBody Map<String, Object> body) {
        return ai.docHelp((List<Map<String, Object>>) (List<?>) arr(body.get("docs")), lang(body));
    }

    @GetMapping("/funds/search")
    public Map<String, Object> search(@RequestParam String q) throws Exception {
        if (q.trim().length() < 3 || !market.enabled()) return obj("results", List.of());
        return obj("results", market.search(q.trim(), 12));
    }

    @PostMapping("/leads")
    public ResponseEntity<Map<String, Object>> lead(@RequestBody Map<String, Object> lead) throws IOException {
        if (!truthy(lead.get("investor")) || !truthy(lead.get("phone"))) throw new XrayService.BadRequest("Name and mobile number are required");
        return ResponseEntity.status(HttpStatus.CREATED).body(obj("ok", true, "lead", leads.save(lead)));
    }

    @GetMapping("/leads")
    public Map<String, Object> leads() throws IOException { return obj("leads", leads.list()); }

    @GetMapping("/stats")
    public Map<String, Object> stats() throws IOException { return leads.stats(); }

    private static String lang(Map<String, Object> body) { return String.valueOf(body.getOrDefault("lang", "en")); }
    private static boolean demo(Map<String, Object> body) { return !Boolean.FALSE.equals(body.get("demo")); }

    @ExceptionHandler(XrayService.BadRequest.class)
    public ResponseEntity<Map<String, Object>> bad(XrayService.BadRequest e) {
        return ResponseEntity.badRequest().body(obj("error", e.getMessage()));
    }
}
