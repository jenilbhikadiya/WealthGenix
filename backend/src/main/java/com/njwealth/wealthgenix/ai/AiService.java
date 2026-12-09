package com.njwealth.wealthgenix.ai;

import com.njwealth.wealthgenix.narrative.Narrator;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static com.njwealth.wealthgenix.engine.Js.*;

/**
 * AI layer: forwards the rules engine's analysis to NJ's self-hosted model
 * (any OpenAI-compatible /chat/completions endpoint: vLLM, Ollama, Qwen via
 * DashScope compatible mode...) with the agent file as the system prompt.
 * With no model configured, or if the model fails, the deterministic
 * {@link Narrator} answers instead, so the app never breaks.
 * Prompts are the same as web/server.py.
 */
@Service
public class AiService {
    private static final Logger log = LoggerFactory.getLogger(AiService.class);

    static final String GUARDRAILS = """

            ---
            ## Output contract (added by the X-Ray server)
            - Use ONLY numbers present in the analysis JSON. Do not invent figures, funds or holdings.
            - Never guarantee returns. You provide insights, not investment advice.
            - Cite only sources listed in analysis.data.sources, with their as-of date. You cannot browse the web.
            - If analysis.data.mode is "illustrative", say the figures are illustrative.
            """;

    static final String XRAY_FORMAT = """
            Return ONLY a JSON object, no markdown fences, with exactly these keys:
            {
              "headline": "one sentence, max 18 words, addresses the investor by first name and states the score",
              "summary": "2 sentences on the overall picture",
              "insights": {"cost": "...", "overlap": "...", "performance": "...", "allocation": "...", "goal": "...", "fixedIncome": "only if that check is present", "concentration": "only if that check is present", "tax": "only if that check is present"},
              "actions": [{"title": "max 7 words", "why": "one sentence"}, {"title": "...", "why": "..."}, {"title": "...", "why": "..."}],
              "nj_message": "1-2 sentences steering toward NJ appropriate to the investor's status",
              "partner_pitch": "one sentence inviting a call with the NJ partner",
              "data_note": "one short sentence on data freshness and source, e.g. 'Returns from AMFI NAVs as of 2 Dec 2026.'"
            }
            Each insight is 1-2 plain-language sentences explaining that check's numbers.
            If analysis.family is present, it is a household X-Ray: speak to the family, and mention the member scores where useful.""";

    static final String DOC_FORMAT = """
            An investor uploaded documents to the X-Ray that cannot be used. For each one you get the file name,
            the document type the server detected, and which required fields it found or is missing. You never see the contents.
            Field keys: holder = investor name and PAN; holdings = names of funds, shares, bonds or gold held; ids = folio numbers or ISINs;
            units = units or quantity held; value = current market value or NAV; date = statement date; cost = purchase cost (optional).
            Document types: bank-statement, salary-slip, form16-itr, invoice, insurance, identity, credit-card, loan, contract-note
            (trades, not holdings), capital-gains (sales, not holdings), scanned (image-only PDF, no text), statement-unread
            (looks like a holdings statement but its layout could not be read), unknown.
            The documents the X-Ray accepts: a CAMS or KFintech Consolidated Account Statement (CAS, detailed, PDF) for mutual funds,
            and an NSDL or CDSL CAS for shares, ETFs, bonds and gold bonds held in demat. Several PDFs can be sent together in one .zip.
            Return ONLY a JSON object, no markdown fences, with exactly these keys:
            {
              "message": "2-3 friendly sentences: name each file, say what it looks like and why it cannot be used, and what is missing",
              "needs": ["each piece of data the document must show, short phrases"],
              "upload": ["2-3 short lines: which document to upload instead and where to get it (camsonline.com, kfintech.com, nsdl.co.in, cdslindia.com)"]
            }
            Do not ask for or mention any number from the documents. Do not give investment advice.""";

    static final Map<String, String> LANG_NAMES = Map.of("hi", "Hindi (हिन्दी, Devanagari script)", "gu", "Gujarati (ગુજરાતી, Gujarati script)");

    private final Narrator narrator;
    private final ObjectMapper mapper;
    private final String baseUrl, apiKey, model, agentFile;
    private final double temperature;
    private final HttpClient http;

    public AiService(Narrator narrator, ObjectMapper mapper,
                     @Value("${wealthgenix.ai.base-url:}") String baseUrl,
                     @Value("${wealthgenix.ai.api-key:}") String apiKey,
                     @Value("${wealthgenix.ai.model:qwen}") String model,
                     @Value("${wealthgenix.ai.agent-file:}") String agentFile,
                     @Value("${wealthgenix.ai.temperature:0.4}") double temperature,
                     @Value("${wealthgenix.ai.timeout-seconds:60}") long timeout) {
        this.narrator = narrator;
        this.mapper = mapper;
        this.baseUrl = baseUrl.replaceAll("/+$", "");
        this.apiKey = apiKey;
        this.model = model;
        this.agentFile = agentFile;
        this.temperature = temperature;
        this.http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
        this.timeout = Duration.ofSeconds(timeout);
    }
    private final Duration timeout;

    public boolean live() { return !baseUrl.isEmpty(); }
    public String model() { return live() ? model : null; }

    String agentPrompt() {
        String text;
        try {
            text = !agentFile.isBlank() ? Files.readString(Path.of(agentFile))
                    : new String(new ClassPathResource("agent/agent.md").getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            text = "You are WealthGenix, an AI portfolio analyst for NJ Wealth.";
        }
        return text + GUARDRAILS + "\nToday's date: " + LocalDate.now() + ".\n";
    }

    static String langNote(String lang, boolean chat) {
        String name = LANG_NAMES.get(lang);
        if (name == null) return "";
        String keep = "Keep fund, scheme, company and people's names, NJ, WealthGenix, X-Ray, NJ E-Wealth, SIP, FD, IPO, ELSS, "
                + "Nifty 50, and every number and ₹ amount exactly as in the data.";
        if (chat) return "\nAlways answer in " + name + ", even if the question is in English. " + keep;
        return "\n\nLANGUAGE: write every string value in " + name + ". " + keep
                + " Also add a \"facts\" object with the same keys as \"insights\", each a one-line plain statement of that check's main number, "
                + "and a \"reasons\" array with one short sentence starting with the local word for 'Why:' for each item of "
                + "analysis.njSuggestions, in the same order. JSON keys stay in English.";
    }

    private static Map<String, Object> compact(Map<String, Object> analysis) {
        Map<String, Object> a = new LinkedHashMap<>(analysis);
        a.remove("benchmarks");
        return a;
    }

    String llm(List<Map<String, Object>> messages, int maxTokens, boolean jsonMode) throws Exception {
        Map<String, Object> body = obj("model", model, "messages", messages, "temperature", temperature, "max_tokens", maxTokens);
        if (jsonMode) body.put("response_format", obj("type", "json_object"));
        HttpRequest.Builder rb = HttpRequest.newBuilder(URI.create(baseUrl + "/chat/completions")).timeout(timeout)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)));
        if (!apiKey.isBlank()) rb.header("Authorization", "Bearer " + apiKey);
        HttpResponse<String> r = http.send(rb.build(), HttpResponse.BodyHandlers.ofString());
        if (jsonMode && (r.statusCode() == 400 || r.statusCode() == 422)) return llm(messages, maxTokens, false); // server rejects response_format
        if (r.statusCode() / 100 != 2) throw new IOException("model HTTP " + r.statusCode());
        Map<String, Object> data = mapper.readValue(r.body(), new TypeReference<Map<String, Object>>() {});
        Object content = map(map(arr(data.get("choices")).get(0)).get("message")).get("content");
        String text = content == null ? "" : content.toString();
        return text.replaceAll("(?s)<think>.*?</think>", "").trim(); // Qwen3 thinking models
    }

    Map<String, Object> parseJson(String text) {
        text = text.trim().replaceAll("(?m)^```(?:json)?|```$", "").trim();
        Matcher m = Pattern.compile("(?s)\\{.*\\}").matcher(text);
        return mapper.readValue(m.find() ? m.group() : text, new TypeReference<Map<String, Object>>() {});
    }

    /** The report text from the offline writer only (no model call). */
    public Map<String, Object> offline(Map<String, Object> analysis, String lang) {
        return narrator.write(analysis, Narrator.lang(lang));
    }

    /** The AI report: offline writer as the base, overlaid with the model's answer when it works. */
    @SuppressWarnings("unchecked")
    public Map<String, Object> explain(Map<String, Object> analysis, String lang) {
        lang = Narrator.lang(lang);
        Map<String, Object> base = narrator.write(analysis, lang);
        if (!live()) return base;
        try {
            String text = llm(List.of(
                    obj("role", "system", "content", agentPrompt()),
                    obj("role", "user", "content", "Portfolio analysis from the X-Ray rules engine:\n"
                            + mapper.writeValueAsString(compact(analysis)) + "\n\n" + XRAY_FORMAT + langNote(lang, false))),
                    LANG_NAMES.containsKey(lang) ? 1600 : 900, true);
            Map<String, Object> ai = parseJson(text);
            if (!truthy(ai.get("headline"))) return base;
            Map<String, Object> out = new LinkedHashMap<>(base);
            out.putAll(ai);
            Map<String, Object> ins = new LinkedHashMap<>((Map<String, Object>) base.get("insights"));
            if (ai.get("insights") instanceof Map<?, ?> m) ins.putAll((Map<String, Object>) m);
            out.put("insights", ins);
            Map<String, Object> facts = new LinkedHashMap<>((Map<String, Object>) base.get("facts"));
            if (ai.get("facts") instanceof Map<?, ?> m) facts.putAll((Map<String, Object>) m);
            out.put("facts", facts);
            out.put("source", "live");
            out.put("model", model);
            return out;
        } catch (Exception e) {
            log.warn("live AI failed, using offline writer: {}", e.toString());
            return base;
        }
    }

    public Map<String, Object> chat(Map<String, Object> analysis, List<Map<String, Object>> messages, String lang) {
        lang = Narrator.lang(lang);
        if (live()) {
            try {
                List<Map<String, Object>> history = messages.stream()
                        .filter(m -> "user".equals(m.get("role")) || "assistant".equals(m.get("role"))).toList();
                history = history.subList(Math.max(0, history.size() - 10), history.size());
                List<Map<String, Object>> all = new ArrayList<>();
                all.add(obj("role", "system", "content", agentPrompt() + "\nThe investor's X-Ray analysis:\n"
                        + mapper.writeValueAsString(compact(analysis)) + "\nAnswer in at most 80 words. Plain text, no markdown." + langNote(lang, true)));
                all.addAll(history);
                return obj("reply", llm(all, 300, false), "source", "live", "model", model);
            } catch (Exception e) {
                log.warn("live chat failed: {}", e.toString());
            }
        }
        String q = messages.isEmpty() ? "" : String.valueOf(messages.get(messages.size() - 1).get("content"));
        return obj("reply", narrator.chat(analysis, q, lang), "source", "offline", "model", null);
    }

    // ------------------------------------------------------------------ document help
    static final Map<String, String> FIELD_LABEL = new LinkedHashMap<>();
    static final Map<String, String> KIND_LABEL = new LinkedHashMap<>();
    static final List<String> UPLOAD = List.of(
            "Consolidated Account Statement (CAS) from CAMS or KFintech for all your mutual funds. Request the detailed statement free at camsonline.com or kfintech.com.",
            "NSDL or CDSL CAS for shares, ETFs, bonds and gold bonds in your demat account. It is emailed every month, or download it at nsdl.co.in or cdslindia.com.",
            "Upload the PDF exactly as you received it. Its password is usually your PAN in capitals. You can put several statements in one .zip.");
    static {
        FIELD_LABEL.put("holder", "Investor name and PAN");
        FIELD_LABEL.put("holdings", "Names of the funds, shares, bonds or gold you hold");
        FIELD_LABEL.put("ids", "Folio numbers or ISIN codes");
        FIELD_LABEL.put("units", "Units or quantity held");
        FIELD_LABEL.put("value", "Current market value or NAV");
        FIELD_LABEL.put("date", "Statement date");
        FIELD_LABEL.put("cost", "Purchase cost (optional, for accurate gains)");
        KIND_LABEL.put("bank-statement", "a bank account statement");
        KIND_LABEL.put("salary-slip", "a salary slip");
        KIND_LABEL.put("form16-itr", "a Form 16 or income tax return");
        KIND_LABEL.put("invoice", "an invoice or bill");
        KIND_LABEL.put("insurance", "an insurance policy");
        KIND_LABEL.put("identity", "an identity document");
        KIND_LABEL.put("credit-card", "a credit card statement");
        KIND_LABEL.put("loan", "a loan document");
        KIND_LABEL.put("contract-note", "a broker contract note, which lists trades, not what you hold today");
        KIND_LABEL.put("capital-gains", "a capital gains statement, which lists what you sold, not what you hold today");
        KIND_LABEL.put("scanned", "a scanned or image-only PDF with no readable text");
        KIND_LABEL.put("statement-unread", "an investment statement in a layout we cannot read yet");
        KIND_LABEL.put("unknown", "a document that is not an investment statement");
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> docHelpOffline(List<Map<String, Object>> docs, String lang) {
        java.util.function.UnaryOperator<String> low = x -> x.matches("^[A-Z][a-z].*") ? Character.toLowerCase(x.charAt(0)) + x.substring(1) : x;
        java.util.function.Function<List<String>, String> list = keys -> String.join(", ",
                keys.stream().map(k -> low.apply(narrator.t(FIELD_LABEL.get(k), lang))).toList());
        List<String> lines = new ArrayList<>();
        for (Map<String, Object> d : docs) {
            String kind = String.valueOf(d.get("kind"));
            String s = narrator.f("doc.looks", lang, Map.of("file", String.valueOf(d.get("name")), "kind", narrator.t(KIND_LABEL.getOrDefault(kind, KIND_LABEL.get("unknown")), lang)));
            List<String> missing = (List<String>) (List<?>) arr(d.get("missing"));
            if (!missing.isEmpty() && !"scanned".equals(kind)) s += " " + narrator.f("doc.missing", lang, Map.of("list", list.apply(missing)));
            lines.add(s);
        }
        if (docs.isEmpty()) lines.add(narrator.f("doc.need", lang, Map.of("list", list.apply(List.of("holdings", "ids", "units", "value")))));
        return obj("message", String.join(" ", lines),
                "needs", FIELD_LABEL.values().stream().map(x -> narrator.t(x, lang)).toList(),
                "upload", UPLOAD.stream().map(x -> narrator.t(x, lang)).toList(), "source", "offline", "lang", lang);
    }

    /** Explain why uploaded documents cannot be used. Only type + field names go to the model, never contents. */
    @SuppressWarnings("unchecked")
    public Map<String, Object> docHelp(List<Map<String, Object>> docs, String lang) {
        lang = Narrator.lang(lang);
        Map<String, Object> base = docHelpOffline(docs, lang);
        if (!live() || docs.isEmpty()) return base;
        try {
            List<Map<String, Object>> slim = docs.stream().limit(20)
                    .map(d -> obj("name", d.get("name"), "kind", d.get("kind"), "found", d.getOrDefault("found", List.of()), "missing", d.getOrDefault("missing", List.of()))).toList();
            Map<String, Object> ai = parseJson(llm(List.of(
                    obj("role", "system", "content", agentPrompt()),
                    obj("role", "user", "content", DOC_FORMAT + "\n\nRejected documents:\n" + mapper.writeValueAsString(slim) + langNote(lang, true))), 700, true));
            if (!truthy(ai.get("message"))) return base;
            Map<String, Object> out = new LinkedHashMap<>(base);
            out.put("message", ai.get("message"));
            if (!arr(ai.get("needs")).isEmpty()) out.put("needs", ai.get("needs"));
            if (!arr(ai.get("upload")).isEmpty()) out.put("upload", ai.get("upload"));
            out.put("source", "live");
            out.put("model", model);
            return out;
        } catch (Exception e) {
            log.warn("live document check failed: {}", e.toString());
            return base;
        }
    }
}
