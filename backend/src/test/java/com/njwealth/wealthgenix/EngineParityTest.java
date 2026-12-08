package com.njwealth.wealthgenix;

import com.njwealth.wealthgenix.config.XrayConfigService;
import com.njwealth.wealthgenix.engine.RulesEngine;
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
 * The Java engine must give exactly the analysis the web engine gives.
 * Fixtures in src/test/resources/parity come from web/js/engine.js
 * (node backend/scripts/sync-from-web.mjs).
 */
class EngineParityTest {
    static final ObjectMapper M = JsonMapper.builder().build();

    @TestFactory
    Stream<DynamicTest> sameAsWebEngine() throws Exception {
        Map<String, Object> cfg = XrayConfigService.load(M);
        File[] files = new File("src/test/resources/parity").listFiles((d, n) -> n.endsWith(".json"));
        assertNotNull(files);
        Arrays.sort(files);
        return Arrays.stream(files).map(f -> DynamicTest.dynamicTest(f.getName(), () -> {
            Map<String, Object> fx = M.readValue(f, new TypeReference<Map<String, Object>>() {});
            @SuppressWarnings("unchecked") Map<String, Object> input = (Map<String, Object>) fx.get("input");
            Object expected = fx.get("analysis");
            Object actual = M.readValue(M.writeValueAsString(RulesEngine.analyse(input, cfg)), Object.class);
            List<String> diffs = new ArrayList<>();
            diff("$", expected, actual, diffs);
            assertTrue(diffs.isEmpty(), f.getName() + " differs:\n" + String.join("\n", diffs.subList(0, Math.min(25, diffs.size()))));
        }));
    }

    static void diff(String path, Object e, Object a, List<String> out) {
        if (e instanceof Map<?, ?> em && a instanceof Map<?, ?> am) {
            Set<Object> keys = new TreeSet<>(Comparator.comparing(Object::toString));
            keys.addAll(em.keySet()); keys.addAll(am.keySet());
            for (Object k : keys) {
                if (!em.containsKey(k) && am.get(k) == null) continue; // JS drops undefined; null is equivalent
                if (!am.containsKey(k) && em.get(k) == null) continue;
                diff(path + "." + k, em.get(k), am.get(k), out);
            }
        } else if (e instanceof List<?> el && a instanceof List<?> al) {
            if (el.size() != al.size()) { out.add(path + " size " + el.size() + " vs " + al.size()); return; }
            for (int i = 0; i < el.size(); i++) diff(path + "[" + i + "]", el.get(i), al.get(i), out);
        } else if (e instanceof Number en && a instanceof Number an) {
            if (Math.abs(en.doubleValue() - an.doubleValue()) > 1e-6 * Math.max(1, Math.abs(en.doubleValue())))
                out.add(path + ": " + e + " vs " + a);
        } else if (!Objects.equals(e, a)) out.add(path + ": " + e + " vs " + a);
    }
}
