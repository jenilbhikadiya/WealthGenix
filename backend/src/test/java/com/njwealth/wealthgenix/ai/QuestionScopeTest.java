package com.njwealth.wealthgenix.ai;

import org.junit.jupiter.api.Test;

import java.util.*;

import static org.junit.jupiter.api.Assertions.*;

/** Same cases as the web server's question_scope(). */
class QuestionScopeTest {
    static final Map<String, Object> A = Map.of("holdings", List.of(Map.of("name", "Zenith Value Fund"), Map.of("name", "Apex Bluechip Fund")));
    static List<Map<String, Object>> u(String q) { return List.of(Map.of("role", "user", "content", q)); }

    @Test
    void classifiesQuestions() {
        Map<String, String> cases = new LinkedHashMap<>();
        cases.put("What is an expense ratio?", "general");
        cases.put("Is it bad to hold two large cap funds?", "general");
        cases.put("How do I start a SIP?", "general");
        cases.put("What should I know about ELSS?", "general");
        cases.put("SIP क्या है?", "general");
        cases.put("Is my portfolio diversified?", "portfolio");
        cases.put("Should I keep Zenith Value Fund?", "portfolio");
        cases.put("Tell me about apex bluechip", "portfolio");
        cases.put("Am I taking too much risk?", "portfolio");
        cases.put("मेरा पोर्टफोलियो कैसा है?", "portfolio");
        cases.put("મારા ફંડ કેવા છે?", "portfolio");
        cases.forEach((q, want) -> assertEquals(want, AiService.questionScope(u(q), A), q));
        assertEquals("general", AiService.questionScope(u("Is my portfolio ok?"), null), "no X-Ray yet");
    }

    @Test
    void followUpKeepsType() {
        List<Map<String, Object>> h = List.of(Map.of("role", "user", "content", "Is my portfolio diversified?"),
                Map.of("role", "assistant", "content", "..."), Map.of("role", "user", "content", "and the cost?"));
        assertEquals("portfolio", AiService.questionScope(h, A));
        List<Map<String, Object>> g = List.of(Map.of("role", "user", "content", "What is ELSS?"),
                Map.of("role", "assistant", "content", "..."), Map.of("role", "user", "content", "and lock-in?"));
        assertEquals("general", AiService.questionScope(g, A));
    }

    @Test
    void tagsLatestUserTurn() {
        List<Map<String, Object>> out = AiService.tagLastUser(u("What is NAV?"), "general");
        assertTrue(String.valueOf(out.get(0).get("content")).endsWith("(Question type: GENERAL)"));
    }
}
