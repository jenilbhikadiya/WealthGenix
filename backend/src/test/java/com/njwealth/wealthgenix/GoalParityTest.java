package com.njwealth.wealthgenix;

import com.njwealth.wealthgenix.config.XrayConfigService;
import com.njwealth.wealthgenix.engine.GoalPlanner;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.io.File;
import java.util.*;
import java.util.stream.Stream;

import static org.junit.jupiter.api.Assertions.*;

/**
 * The Java GoalPlanner must give exactly the plan web/js/engine.js goalPlan gives.
 * Fixtures in src/test/resources/goal come from node backend/scripts/sync-from-web.mjs.
 */
class GoalParityTest {
    static final ObjectMapper M = JsonMapper.builder().build();

    @TestFactory
    Stream<DynamicTest> sameAsWebGoalPlan() throws Exception {
        Map<String, Object> cfg = XrayConfigService.load(M);
        File[] files = new File("src/test/resources/goal").listFiles((d, n) -> n.endsWith(".json"));
        assertNotNull(files);
        Arrays.sort(files);
        return Arrays.stream(files).map(f -> DynamicTest.dynamicTest(f.getName(), () -> {
            Map<String, Object> fx = M.readValue(f, new TypeReference<Map<String, Object>>() {});
            @SuppressWarnings("unchecked") Map<String, Object> input = (Map<String, Object>) fx.get("input");
            Object actual = M.readValue(M.writeValueAsString(GoalPlanner.plan(input, cfg)), Object.class);
            List<String> diffs = new ArrayList<>();
            EngineParityTest.diff("$", fx.get("plan"), actual, diffs);
            assertTrue(diffs.isEmpty(), f.getName() + " differs:\n" + String.join("\n", diffs));
        }));
    }
}
