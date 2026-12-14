package com.njwealth.wealthgenix.ai;

import com.njwealth.wealthgenix.engine.Rulebook;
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
            ## Output contract (added by the scan server)
            - About the investor's own portfolio, use ONLY numbers present in the analysis JSON. Do not invent figures, funds or holdings.
            - analysis.rules lists the rulebook rules that fired. Explain them; never add, drop or recompute a rule or its numbers.
            - In chat, follow the "(Question type: ...)" tag on the latest message: GENERAL = no portfolio talk at all;
              PORTFOLIO = general principle first, then the investor's own numbers.
            - General questions about Indian mutual funds may be answered from general knowledge (agent section 12).
              Never invent a scheme's return figure.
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
            Each insight is 1-2 plain-language sentences explaining that check's numbers. Base each insight on the first item in
            analysis.rules.issues whose "check" matches that key (keep its numbers and names exactly); if none matches, use the
            check's fact. Lead the headline and summary with the first high-severity issues. Never mention rule ids.
            If analysis.family is present, it is a household scan: speak to the family, and mention the member scores where useful.""";

    static final String DOC_FORMAT = """
            An investor uploaded documents to the scan that cannot be used. For each one you get the file name,
            the document type the server detected, and which required fields it found or is missing. You never see the contents.
            Field keys: holder = investor name and PAN; holdings = names of funds, shares, bonds or gold held; ids = folio numbers or ISINs;
            units = units or quantity held; value = current market value or NAV; date = statement date; cost = purchase cost (optional).
            Document types: bank-statement, salary-slip, form16-itr, invoice, insurance, identity, credit-card, loan, contract-note
            (trades, not holdings), capital-gains (sales, not holdings), scanned (image-only PDF, no text), statement-unread
            (looks like a holdings statement but its layout could not be read), unknown.
            The documents the scan accepts: a CAMS or KFintech Consolidated Account Statement (CAS, detailed, PDF) for mutual funds,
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
                     @Value("${wealthgenix.ai.timeout-seconds:60}") long timeout,
                     @Value("${wealthgenix.ai.thinking:false}") boolean thinking) {
        this.thinking = thinking;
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
    /** Qwen3 thinking eats the answer's token budget; off unless wealthgenix.ai.thinking=true (same as XRAY_LLM_THINKING in the web server). */
    private final boolean thinking;
    private volatile boolean extrasOk = true;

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
        String keep = "Keep fund, scheme, company and people's names, NJ, WealthGenix, NJ E-Wealth, SIP, FD, IPO, ELSS, "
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
        if (a.containsKey("rules")) a.put("rules", Rulebook.forModel(a.get("rules")));
        return a;
    }

    // ------------------------------------------------------------------ question type
    // GENERAL ("what is an expense ratio?") gets a general answer with no
    // portfolio data in the prompt; PORTFOLIO ("is my portfolio diversified?")
    // gets general knowledge plus the scan. Same rules as question_scope() in
    // web/server.py and questionScope() in web/js/ai.js.
    static final Pattern PERSONAL = Pattern.compile(String.join("|",
            "\\b(my|mine|our|ours|myself)\\b",
            "\\b(should|shall|must|would) i (buy|sell|keep|hold|invest|switch|redeem|stop|continue|add|exit|move|increase|reduce|start|put|change|worry|do)\\b",
            "\\bam i\\b", "\\bdo i need\\b", "\\bdo i (have|hold|own)\\b", "\\bdid i\\b", "\\bcan i afford\\b",
            "\\bi (have|hold|own|invested|bought)\\b", "\\bi'?ve (invested|bought|got)\\b", "\\bi'?m (invested|holding)\\b",
            "\\b(for|suit|suits|suitable for|right for|good for) me\\b",
            "\\bx-?ray\\b", "\\bscan\\b", "\\bscore\\b", "\\breport\\b", "\\b(this|the) portfolio\\b", "\\bholdings?\\b",
            "मेरा|मेरे|मेरी|मुझे|मैंने|हमारा|हमारे|हमारी|क्या मैं|मेरे लिए|पोर्टफोलियो",
            "મારું|મારો|મારા|મારી|મને|મેં|અમારું|અમારા|અમારી|શું હું|મારા માટે|પોર્ટફોલિયો"), Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);
    static final Pattern FOLLOW_UP = Pattern.compile("^\\s*(and|also|what about|how about|why|then|so|ok|okay|और|तो|क्यों|અને|તો|કેમ)(\\s|$|[?,.!])",
            Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE);

    static boolean isPersonal(String q, Map<String, Object> analysis) {
        String s = q == null ? "" : q.toLowerCase(Locale.ROOT);
        if (PERSONAL.matcher(s).find()) return true;
        if (analysis == null) return false;
        for (Object o : arr(analysis.get("holdings"))) {
            Map<String, Object> h = map(o);
            if (h == null) continue;
            String[] w = String.valueOf(h.getOrDefault("name", "")).toLowerCase(Locale.ROOT).trim().split("\\s+");
            String key = String.join(" ", Arrays.copyOfRange(w, 0, Math.min(2, w.length)));
            if (key.length() >= 6 && s.contains(key)) return true;
        }
        return false;
    }

    /** "portfolio" or "general" for the latest user message. */
    static String questionScope(List<Map<String, Object>> messages, Map<String, Object> analysis) {
        List<String> users = new ArrayList<>();
        for (Map<String, Object> m : messages) if ("user".equals(m.get("role"))) users.add(String.valueOf(m.getOrDefault("content", "")));
        if (users.isEmpty() || analysis == null || analysis.isEmpty()) return "general";
        String q = users.get(users.size() - 1);
        if (isPersonal(q, analysis)) return "portfolio";
        if (users.size() > 1 && (q.trim().split("\\s+").length <= 5 || FOLLOW_UP.matcher(q).find()))
            return isPersonal(users.get(users.size() - 2), analysis) ? "portfolio" : "general";
        return "general";
    }

    static final Map<String, String> SCOPE_NOTE = Map.of(
            "general", "\nQUESTION TYPE: GENERAL. The latest question is about investing in general, not about this investor. "
                    + "Answer it from general knowledge (agent section 12) like a teacher. Do NOT mention the investor's portfolio, "
                    + "score, funds, holdings, goal, numbers, scan or report, and do not say 'in your case'.",
            "portfolio", "\nQUESTION TYPE: PORTFOLIO. The latest question is about the investor's own money. Answer in this order: "
                    + "1) one sentence of the general principle, 2) what their scan shows, using the matching item in "
                    + "analysis.rules.issues (exact numbers and names), 3) what it means for their goal, 4) one next step "
                    + "(the rule's action, an NJ option, or the free NJ partner call).");

    /** Offline general answer topic (port of generalTopic in web/js/ai.js; templates gen.* in phrases.json). */
    static String generalTopic(String q) {
        String s = q == null ? "" : q.toLowerCase(Locale.ROOT);
        String[][] topics = {
                {"review", "review|my portfolio|my fund|my score|health|x-?ray|\\bscan\\b|स्कैन|સ્કેન|पोर्टफोलियो|मेरे फंड|પોર્ટફોલિયો|મારા ફંડ"},
                {"sip", "\\bsip\\b|एसआईपी|એસઆઈપી|monthly"},
                {"start", "start|begin|beginner|new to|शुरू|શરૂ"},
                {"mf", "mutual fund|what is a fund|explain|म्यूचुअल|समझा|મ્યુચ્યુઅલ|સમજાવ"},
                {"tax", "tax|80c|elss|टैक्स|ટેક્સ|કર"},
                {"risk", "risk|safe|fd|deposit|bond|जोखिम|सुरक्षित|જોખમ|સુરક્ષિત"},
                {"nj", "\\bnj\\b|partner|e-?wealth|app|पार्टनर|પાર્ટનર"}};
        for (String[] t : topics) if (Pattern.compile(t[1]).matcher(s).find()) return t[0];
        return "default";
    }

    /** Tag the latest user turn with its question type: small models follow an instruction next to the question best. */
    static List<Map<String, Object>> tagLastUser(List<Map<String, Object>> history, String scope) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> m : history) out.add(new LinkedHashMap<>(m));
        for (int i = out.size() - 1; i >= 0; i--) {
            if ("user".equals(out.get(i).get("role"))) {
                out.get(i).put("content", out.get(i).getOrDefault("content", "") + "\n\n(Question type: " + scope.toUpperCase(Locale.ROOT) + ")");
                break;
            }
        }
        return out;
    }

    String llm(List<Map<String, Object>> messages, int maxTokens, boolean jsonMode) throws Exception {
        String text = llmOnce(messages, maxTokens, jsonMode);
        // Empty: usually the reasoning used the whole budget. One more try with room to spare.
        if (text.isEmpty()) text = llmOnce(messages, maxTokens * 2, jsonMode);
        if (text.isEmpty()) throw new IOException("the model returned an empty answer");
        return text;
    }

    private String llmOnce(List<Map<String, Object>> messages, int maxTokens, boolean jsonMode) throws Exception {
        Map<String, Object> body = obj("model", model, "messages", messages, "temperature", temperature, "max_tokens", maxTokens);
        if (jsonMode) body.put("response_format", obj("type", "json_object"));
        boolean extras = !thinking && extrasOk;
        if (extras) body.put("chat_template_kwargs", obj("enable_thinking", false));
        HttpRequest.Builder rb = HttpRequest.newBuilder(URI.create(baseUrl + "/chat/completions")).timeout(timeout)
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)));
        if (!apiKey.isBlank()) rb.header("Authorization", "Bearer " + apiKey);
        HttpResponse<String> r = http.send(rb.build(), HttpResponse.BodyHandlers.ofString());
        if (extras && (r.statusCode() == 400 || r.statusCode() == 422)
                && r.body().matches("(?is).*(chat_template_kwargs|enable_thinking|extra|unrecognized).*")) {
            extrasOk = false; // endpoint rejects unknown fields: send requests without the switch from now on
            log.warn("model endpoint rejects chat_template_kwargs; sending requests without it");
            return llmOnce(messages, maxTokens, jsonMode);
        }
        if (jsonMode && (r.statusCode() == 400 || r.statusCode() == 422)) return llmOnce(messages, maxTokens, false); // server rejects response_format
        if (r.statusCode() / 100 != 2) throw new IOException("model HTTP " + r.statusCode());
        Map<String, Object> data = mapper.readValue(r.body(), new TypeReference<Map<String, Object>>() {});
        Object content = map(map(arr(data.get("choices")).get(0)).get("message")).get("content");
        return stripThink(content == null ? "" : content.toString());
    }

    /** The visible answer without Qwen reasoning: a full block, only a closing tag (2507 models), or cut off mid-thought. */
    static String stripThink(String text) {
        if (text == null) return "";
        int end = text.lastIndexOf("</think>");
        if (end >= 0) text = text.substring(end + 8);
        else if (text.contains("<think>")) text = text.substring(0, text.indexOf("<think>"));
        return text.trim();
    }

    // Small-model hygiene, same rules as clean_reply() in web/server.py: markdown, echoed
    // "(Question type: ...)" tags, chat special tokens, "Assistant:" and repeated sentences.
    private static final Pattern SPECIAL = Pattern.compile("(?i)<\\|[a-z_]{2,20}\\|>|</?s>|\\[/?INST\\]");
    private static final Pattern ECHO = Pattern.compile("(?i)\\(?\\s*Question type:\\s*(GENERAL|PORTFOLIO)\\s*\\)?");
    private static final Pattern ROLE = Pattern.compile("(?i)^\\s*(assistant|wealthgenix|answer|response|ai)\\s*:\\s*");

    static String cleanReply(String text) {
        text = SPECIAL.matcher(stripThink(text)).replaceAll("");
        text = text.replaceAll("```[a-z]*\\n?|```", "");
        text = ECHO.matcher(text).replaceAll("");
        text = ROLE.matcher(text).replaceFirst("");
        List<String> out = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (String line : text.split("\n", -1)) {
            line = line.replaceAll("^\\s{0,3}#{1,6}\\s*", "").replaceAll("^\\s*[*+-]\\s+", "• ")
                    .replaceAll("(\\*\\*|__)(.+?)\\1", "$2").replaceAll("(?<![\\w*])\\*(?!\\s)([^*\\n]+?)(?<!\\s)\\*(?![\\w*])", "$1")
                    .replaceAll("`([^`\\n]+)`", "$1").stripTrailing();
            if (line.isBlank() || line.matches("\\s*[-*_=]{3,}\\s*")) {
                if (!out.isEmpty() && !out.get(out.size() - 1).isEmpty()) out.add("");
                continue;
            }
            List<String> kept = new ArrayList<>();
            for (String sent : line.split("(?<=[.!?।])\\s+")) {
                String key = sent.toLowerCase(Locale.ROOT).replaceAll("\\W+", " ").trim();
                if (key.length() > 12 && !seen.add(key)) continue; // repetition loop
                kept.add(sent);
            }
            if (!kept.isEmpty()) out.add(String.join(" ", kept));
        }
        return String.join("\n", out).trim();
    }

    /** JSON from the model, forgiving prose around it, fences, trailing commas and smart quotes. */
    Map<String, Object> parseJson(String text) {
        text = stripThink(text).replaceAll("(?m)^```(?:json)?|```$", "").trim();
        Matcher m = Pattern.compile("(?s)\\{.*\\}").matcher(text);
        String raw = m.find() ? m.group() : text;
        try {
            return mapper.readValue(raw, new TypeReference<Map<String, Object>>() {});
        } catch (Exception e) {
            String fixed = raw.replaceAll(",\\s*([}\\]])", "$1").replace('\u201c', '"').replace('\u201d', '"');
            return mapper.readValue(fixed, new TypeReference<Map<String, Object>>() {});
        }
    }

    /** A string field from whatever shape a small model used (list, number, map). */
    static String plain(Object v) {
        if (v == null) return "";
        if (v instanceof List<?> l) { StringBuilder b = new StringBuilder(); for (Object x : l) { String p = plain(x); if (!p.isEmpty()) b.append(b.length() > 0 ? " " : "").append(p); } return b.toString(); }
        if (v instanceof Map<?, ?> mm) return plain(mm.containsKey("text") ? mm.get("text") : new ArrayList<>(mm.values()));
        return cleanReply(v.toString()).replace("\n", " ").trim();
    }

    static List<String> plainList(Object v) {
        List<String> out = new ArrayList<>();
        if (v instanceof List<?> l) { for (Object x : l) if (!plain(x).isEmpty()) out.add(plain(x)); }
        else for (String x : plain(v).split("[,;\\n]")) if (!x.isBlank()) out.add(x.trim());
        return out;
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
                    obj("role", "user", "content", "Portfolio analysis from the scan rules engine:\n"
                            + mapper.writeValueAsString(compact(analysis)) + "\n\n" + XRAY_FORMAT + langNote(lang, false))),
                    LANG_NAMES.containsKey(lang) ? 1600 : 900, true);
            Map<String, Object> ai = parseJson(text);
            if (plain(ai.get("headline")).isEmpty()) return base;
            // Only well-formed parts of the model's report are used; the offline writer fills the rest.
            Map<String, Object> out = new LinkedHashMap<>(base);
            for (String k : List.of("headline", "summary", "nj_message", "partner_pitch", "data_note"))
                if (!plain(ai.get(k)).isEmpty()) out.put(k, plain(ai.get(k)));
            for (String k : List.of("insights", "facts")) {
                Map<String, Object> merged = new LinkedHashMap<>(base.get(k) instanceof Map<?, ?> b ? (Map<String, Object>) b : Map.of());
                if (ai.get(k) instanceof Map<?, ?> m) m.forEach((kk, vv) -> { if (!plain(vv).isEmpty()) merged.put(String.valueOf(kk), plain(vv)); });
                out.put(k, merged);
            }
            List<Map<String, Object>> acts = new ArrayList<>();
            for (Object a : arr(ai.get("actions")))
                if (a instanceof Map<?, ?> am && !plain(am.get("title")).isEmpty() && !plain(am.get("why")).isEmpty())
                    acts.add(obj("title", plain(am.get("title")), "why", plain(am.get("why"))));
            if (acts.size() >= 3) out.put("actions", acts.subList(0, 3));
            List<String> reasons = plainList(ai.get("reasons"));
            if (ai.get("reasons") instanceof List<?> && !reasons.isEmpty() && reasons.size() == arr(base.get("reasons")).size()) out.put("reasons", reasons);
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
                String scope = questionScope(history, analysis);
                String context;
                if ("portfolio".equals(scope)) context = "\nThe investor's scan analysis:\n" + mapper.writeValueAsString(compact(analysis));
                else if (analysis != null && !analysis.isEmpty()) context = ""; // general question: the portfolio is left out on purpose
                else {
                    String last = "";
                    for (Map<String, Object> m : history) if ("user".equals(m.get("role"))) last = String.valueOf(m.getOrDefault("content", ""));
                    context = "\nThe visitor has not run a scan yet, so you have no portfolio data. Answer general investing questions simply."
                            + (isPersonal(last, null) ? " They asked about their own portfolio: explain the idea in general, then invite them to run the free scan "
                            + "(upload a CAS statement, connect through an Account Aggregator, or type their holdings); it takes about 30 seconds." : "");
                }
                List<Map<String, Object>> all = new ArrayList<>();
                all.add(obj("role", "system", "content", agentPrompt() + context + SCOPE_NOTE.get(scope)
                        + "\nAnswer in at most 80 words. Plain text, no markdown." + langNote(lang, true)));
                all.addAll(tagLastUser(history, scope));
                String reply = cleanReply(llm(all, LANG_NAMES.containsKey(lang) ? 900 : 450, false));
                if (reply.isEmpty()) throw new IOException("the model's answer was empty after cleaning");
                return obj("reply", reply, "source", "live", "model", model);
            } catch (Exception e) {
                log.warn("live chat failed: {}", e.toString());
            }
        }
        String q = messages.isEmpty() ? "" : String.valueOf(messages.get(messages.size() - 1).get("content"));
        // General questions never get portfolio numbers, even offline.
        if (analysis == null || analysis.isEmpty() || "general".equals(questionScope(messages, analysis)))
            return obj("reply", narrator.f("gen." + generalTopic(q), lang, Map.of()), "source", "offline", "model", null);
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
            if (plain(ai.get("message")).isEmpty()) return base;
            Map<String, Object> out = new LinkedHashMap<>(base);
            out.put("message", plain(ai.get("message")));
            if (!plainList(ai.get("needs")).isEmpty()) out.put("needs", plainList(ai.get("needs")));
            if (!plainList(ai.get("upload")).isEmpty()) out.put("upload", plainList(ai.get("upload")));
            out.put("source", "live");
            out.put("model", model);
            return out;
        } catch (Exception e) {
            log.warn("live document check failed: {}", e.toString());
            return base;
        }
    }
}
