package com.njwealth.wealthgenix.scans;

import com.njwealth.wealthgenix.account.AuthService.User;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

/**
 * A user's saved portfolio scans. Each row keeps the portfolio input, a
 * fingerprint of it, and the full result the app showed (analysis, AI text,
 * partner), so opening a saved scan never re-runs the engine or the model.
 * Saving the same portfolio again replaces its row instead of adding a copy.
 */
@Service
public class ScanService {
    static final int MAX_JSON = 4 * 1024 * 1024;
    static final Set<String> SOURCES = Set.of("aa", "upload", "manual", "sample", "family", "ewealth", "other");
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {};
    private static final String SUMMARY = "id, fingerprint, source, title, score, grade, portfolio_value, holdings, lang, ai_source, created_at, opened_at";

    private final JdbcClient db;
    private final ObjectMapper mapper;

    public ScanService(JdbcClient db, ObjectMapper mapper) {
        this.db = db;
        this.mapper = mapper;
    }

    public List<Map<String, Object>> list(User user) {
        return db.sql("SELECT " + SUMMARY + " FROM portfolio_scan WHERE user_id = ? ORDER BY created_at DESC LIMIT 100")
                .param(user.id()).query((rs, i) -> summary(rs)).list();
    }

    /** The saved scan of this exact portfolio, if there is one. */
    public Optional<Map<String, Object>> match(User user, String fingerprint) {
        return db.sql("SELECT " + SUMMARY + " FROM portfolio_scan WHERE user_id = ? AND fingerprint = ? ORDER BY created_at DESC LIMIT 1")
                .params(user.id(), fingerprint).query((rs, i) -> summary(rs)).optional();
    }

    public Map<String, Object> get(User user, String id) {
        Map<String, Object> scan = db.sql("SELECT " + SUMMARY + ", input_json, result_json FROM portfolio_scan WHERE user_id = ? AND id = ?")
                .params(user.id(), id).query((rs, i) -> {
                    Map<String, Object> m = summary(rs);
                    m.put("input", read(rs.getString("input_json")));
                    m.put("result", read(rs.getString("result_json")));
                    return m;
                }).optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Scan not found"));
        Instant now = Instant.now();
        db.sql("UPDATE portfolio_scan SET opened_at = ? WHERE id = ?").params(Timestamp.from(now), id).update();
        scan.put("openedAt", now.toString());
        return scan;
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> save(User user, Map<String, Object> body) {
        if (!(body.get("input") instanceof Map<?, ?> in) || !(body.get("result") instanceof Map<?, ?> res))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "input and result are required");
        Map<String, Object> input = (Map<String, Object>) in, result = (Map<String, Object>) res;
        if (!(input.get("holdings") instanceof List<?> holdings) || holdings.isEmpty())
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "input.holdings is empty");
        String inputJson = mapper.writeValueAsString(input), resultJson = mapper.writeValueAsString(result);
        if (inputJson.length() + resultJson.length() > MAX_JSON)
            throw new ResponseStatusException(HttpStatus.CONTENT_TOO_LARGE, "Scan is too large to save");

        String fp = Fingerprint.of(input);
        String source = String.valueOf(body.getOrDefault("source", "other")).toLowerCase(Locale.ROOT);
        if (!SOURCES.contains(source)) source = "other";
        Map<String, Object> analysis = result.get("analysis") instanceof Map<?, ?> a ? (Map<String, Object>) a : Map.of();
        Map<String, Object> investor = analysis.get("investor") instanceof Map<?, ?> v ? (Map<String, Object>) v : Map.of();
        Map<String, Object> totals = analysis.get("totals") instanceof Map<?, ?> t ? (Map<String, Object>) t : Map.of();
        Map<String, Object> ai = result.get("ai") instanceof Map<?, ?> x ? (Map<String, Object>) x : Map.of();
        String title = cut(Objects.toString(investor.getOrDefault("name", input.get("name")), "My portfolio"), 200);
        Integer score = analysis.get("score") instanceof Number n ? n.intValue() : null;
        Double value = totals.get("value") instanceof Number n ? n.doubleValue() : null;
        String grade = cut(str(analysis.get("grade")), 40), lang = cut(str(body.getOrDefault("lang", ai.get("lang"))), 5), aiSource = cut(str(ai.get("source")), 20);
        Timestamp now = Timestamp.from(Instant.now());

        String id = match(user, fp).map(m -> (String) m.get("id")).orElse(null);
        if (id == null) {
            id = UUID.randomUUID().toString();
            db.sql("INSERT INTO portfolio_scan (id, user_id, fingerprint, source, title, score, grade, portfolio_value, holdings, lang, ai_source, input_json, result_json, created_at) "
                            + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                    .params(id, user.id(), fp, source, title, score, grade, value, holdings.size(), lang, aiSource, inputJson, resultJson, now).update();
        } else {
            db.sql("UPDATE portfolio_scan SET source = ?, title = ?, score = ?, grade = ?, portfolio_value = ?, holdings = ?, lang = ?, ai_source = ?, input_json = ?, result_json = ?, created_at = ? WHERE id = ?")
                    .params(source, title, score, grade, value, holdings.size(), lang, aiSource, inputJson, resultJson, now, id).update();
        }
        return match(user, fp).orElseThrow();
    }

    public boolean delete(User user, String id) {
        return db.sql("DELETE FROM portfolio_scan WHERE user_id = ? AND id = ?").params(user.id(), id).update() > 0;
    }

    private Map<String, Object> summary(ResultSet rs) throws SQLException {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", rs.getString("id"));
        m.put("fingerprint", rs.getString("fingerprint"));
        m.put("source", rs.getString("source"));
        m.put("title", rs.getString("title"));
        m.put("score", rs.getObject("score"));
        m.put("grade", rs.getString("grade"));
        m.put("value", rs.getObject("portfolio_value"));
        m.put("holdings", rs.getObject("holdings"));
        m.put("lang", rs.getString("lang"));
        m.put("aiSource", rs.getString("ai_source"));
        m.put("createdAt", iso(rs.getTimestamp("created_at")));
        m.put("openedAt", iso(rs.getTimestamp("opened_at")));
        return m;
    }

    private Map<String, Object> read(String json) {
        return mapper.readValue(json, MAP);
    }

    private static String iso(Timestamp t) {
        return t == null ? null : t.toInstant().toString();
    }

    private static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }

    private static String cut(String s, int n) {
        return s == null || s.length() <= n ? s : s.substring(0, n);
    }
}
