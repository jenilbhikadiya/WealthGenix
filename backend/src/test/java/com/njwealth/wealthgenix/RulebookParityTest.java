package com.njwealth.wealthgenix;

import com.njwealth.wealthgenix.config.XrayConfigService;
import com.njwealth.wealthgenix.engine.Rulebook;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.io.File;
import java.util.*;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The Java rulebook evaluator must fire exactly the rules web/js/rules.js
 * fires, with the same text. Expected results are in the parity fixtures
 * (node backend/scripts/sync-from-web.mjs).
 */
class RulebookParityTest {
    static final ObjectMapper M = JsonMapper.builder().build();

    @Test
    void rulebookHasMoreThan100UniqueRules() {
        List<Object> rules = (List<Object>) Rulebook.book().get("rules");
        Set<Object> ids = new HashSet<>();
        for (Object r : rules) ids.add(((Map<?, ?>) r).get("id"));
        assertTrue(rules.size() > 100, "rules: " + rules.size());
        assertEquals(rules.size(), ids.size(), "duplicate rule ids");
    }

    @TestFactory
    Stream<DynamicTest> sameAsWebRules() throws Exception {
        Map<String, Object> cfg = XrayConfigService.load(M);
        File[] files = new File("src/test/resources/parity").listFiles((d, n) -> n.endsWith(".json"));
        assertNotNull(files);
        Arrays.sort(files);
        return Arrays.stream(files).map(f -> DynamicTest.dynamicTest(f.getName(), () -> {
            Map<String, Object> fx = M.readValue(f, new TypeReference<Map<String, Object>>() {});
            @SuppressWarnings("unchecked") Map<String, Object> analysis = (Map<String, Object>) fx.get("analysis");
            Object expected = fx.get("rules");
            assertNotNull(expected, f.getName() + " has no rules: rerun sync-from-web.mjs");
            Object actual = M.readValue(M.writeValueAsString(Rulebook.evaluate(analysis, cfg)), Object.class);
            List<String> diffs = new ArrayList<>();
            EngineParityTest.diff("$", expected, actual, diffs);
            assertTrue(diffs.isEmpty(), f.getName() + " differs:\n" + String.join("\n", diffs.subList(0, Math.min(25, diffs.size()))));
        }));
    }
}
