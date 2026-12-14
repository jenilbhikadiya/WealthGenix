package com.njwealth.wealthgenix;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Mobile OTP login (static demo user) and saved scans. */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {"wealthgenix.leads-file=target/test-leads.jsonl", "wealthgenix.live-data=false"})
class AccountScanTest {
    @Autowired MockMvc mvc;

    static final String INPUT = "{\"id\":\"manual\",\"name\":\"Riya Kapoor\",\"avatar\":\"RK\",\"age\":32,\"goal\":{\"name\":\"Home\",\"amount\":2500000,\"years\":5},"
            + "\"holdings\":[{\"fund\":\"apex-blue\",\"invested\":200000,\"value\":240000,\"years\":3},{\"kind\":\"fd\",\"name\":\"SBI FD\",\"invested\":100000,\"value\":104000,\"years\":1}]}";
    // Same portfolio: holdings in another order, other avatar/id, number as text, extra spaces and case.
    static final String SAME = "{\"id\":\"aa\",\"name\":\" riya  kapoor \",\"avatar\":\"R\",\"age\":\"32\",\"goal\":{\"years\":5,\"amount\":2500000.0,\"name\":\"Home\"},"
            + "\"holdings\":[{\"kind\":\"fd\",\"name\":\"SBI FD\",\"invested\":100000,\"value\":104000,\"years\":1},{\"fund\":\"apex-blue\",\"invested\":200000,\"value\":240000,\"years\":3}]}";
    static final String CHANGED = INPUT.replace("240000", "250000");
    static final String RESULT = "{\"analysis\":{\"score\":54,\"grade\":\"Needs attention\",\"investor\":{\"name\":\"Riya Kapoor\"},\"totals\":{\"value\":344000}},"
            + "\"ai\":{\"headline\":\"Your portfolio scores 54/100\",\"source\":\"live\",\"lang\":\"en\"},\"partner\":{\"name\":\"Priya Shah\"}}";

    String login() throws Exception {
        mvc.perform(post("/api/v1/auth/otp").contentType(MediaType.APPLICATION_JSON).content("{\"mobile\":\"+91 98765 43210\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.sentTo").value("+91 ••••••3210"));
        String body = mvc.perform(post("/api/v1/auth/verify").contentType(MediaType.APPLICATION_JSON).content("{\"mobile\":\"9876543210\",\"otp\":\"1234\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.user.mobile").value("9876543210"))
                .andReturn().getResponse().getContentAsString();
        Matcher m = Pattern.compile("\"token\":\"([^\"]+)\"").matcher(body);
        assertTrue(m.find());
        return "Bearer " + m.group(1);
    }

    @Test
    void otpLoginRules() throws Exception {
        mvc.perform(post("/api/v1/auth/otp").contentType(MediaType.APPLICATION_JSON).content("{\"mobile\":\"12345\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.error").exists());
        mvc.perform(post("/api/v1/auth/otp").contentType(MediaType.APPLICATION_JSON).content("{\"mobile\":\"9123456789\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/v1/auth/otp").contentType(MediaType.APPLICATION_JSON).content("{\"mobile\":\"9876543210\"}")).andExpect(status().isOk());
        mvc.perform(post("/api/v1/auth/verify").contentType(MediaType.APPLICATION_JSON).content("{\"mobile\":\"9876543210\",\"otp\":\"0000\"}"))
                .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.error", containsString("4 attempts left")));
        String token = login();
        mvc.perform(get("/api/v1/auth/me").header("Authorization", token)).andExpect(status().isOk()).andExpect(jsonPath("$.user.name").value("Demo investor"));
        mvc.perform(post("/api/v1/auth/logout").header("Authorization", token)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/auth/me").header("Authorization", token)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/scans")).andExpect(status().isUnauthorized());
    }

    @Test
    void savedScanIsReusedForTheSamePortfolioOnly() throws Exception {
        String token = login();
        mvc.perform(post("/api/v1/scans/match").header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content("{\"input\":" + INPUT + "}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.scan").value(nullValue()));
        String saved = mvc.perform(post("/api/v1/scans").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"input\":" + INPUT + ",\"result\":" + RESULT + ",\"source\":\"manual\",\"lang\":\"en\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.score").value(54)).andExpect(jsonPath("$.holdings").value(2))
                .andExpect(jsonPath("$.source").value("manual")).andExpect(jsonPath("$.aiSource").value("live"))
                .andReturn().getResponse().getContentAsString();
        String id = saved.replaceAll("(?s).*\"id\":\"([^\"]+)\".*", "$1");

        mvc.perform(post("/api/v1/scans/match").header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content("{\"input\":" + SAME + "}"))
                .andExpect(jsonPath("$.scan.id").value(id));
        mvc.perform(post("/api/v1/scans/match").header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content("{\"input\":" + CHANGED + "}"))
                .andExpect(jsonPath("$.scan").value(nullValue()));

        // Saving the same portfolio again (from AA this time) updates the row, no duplicate.
        mvc.perform(post("/api/v1/scans").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                .content("{\"input\":" + SAME + ",\"result\":" + RESULT + ",\"source\":\"aa\"}")).andExpect(jsonPath("$.id").value(id));
        mvc.perform(get("/api/v1/scans").header("Authorization", token))
                .andExpect(jsonPath("$.scans[?(@.id == '" + id + "')]", hasSize(1))).andExpect(jsonPath("$.scans[0].source").value("aa"));

        mvc.perform(get("/api/v1/scans/" + id).header("Authorization", token)).andExpect(status().isOk())
                .andExpect(jsonPath("$.result.ai.headline").value("Your portfolio scores 54/100"))
                .andExpect(jsonPath("$.result.partner.name").value("Priya Shah"))
                .andExpect(jsonPath("$.input.holdings", hasSize(2))).andExpect(jsonPath("$.openedAt").exists());

        mvc.perform(post("/api/v1/scans").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                .content("{\"input\":{\"holdings\":[]},\"result\":{}}")).andExpect(status().isBadRequest());
        mvc.perform(delete("/api/v1/scans/" + id).header("Authorization", token)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/scans/" + id).header("Authorization", token)).andExpect(status().isNotFound());
    }
}
