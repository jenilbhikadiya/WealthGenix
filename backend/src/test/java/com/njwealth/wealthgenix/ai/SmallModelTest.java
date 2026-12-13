package com.njwealth.wealthgenix.ai;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

/** Answers from a small, sloppy model are cleaned the same way as web/server.py clean_reply(). */
class SmallModelTest {
    @Test
    void cleansChatReplies() {
        String dumb = "Assistant: **Sure!** Here is the answer.\n\n### Answer\n* A SIP is a *monthly* investment.\n* It is **simple**.\n"
                + "A SIP is a monthly investment. A SIP is a monthly investment.\n\n(Question type: GENERAL)<|im_end|>";
        assertEquals("Sure! Here is the answer.\n\nAnswer\n• A SIP is a monthly investment.\n• It is simple.", AiService.cleanReply(dumb));
        assertEquals("Costs are 1.2% vs 0.5%. NAV is ₹10.5.", AiService.cleanReply("Costs are 1.2% vs 0.5%. NAV is ₹10.5."));
    }

    @Test
    void stripsQwenThinking() {
        assertEquals("Hi", AiService.stripThink("<think>plan</think>\n\nHi"));
        assertEquals("Hi", AiService.stripThink("reasoning only </think> Hi"));
        assertEquals("", AiService.stripThink("<think>cut off mid thought"));
    }

    @Test
    void readsFieldsOfAnyShape() {
        assertEquals("Talk to NJ", AiService.plain(java.util.List.of("**Talk** to NJ")));
        assertEquals(java.util.List.of("fund names", "units"), AiService.plainList("fund names, units"));
    }
}
