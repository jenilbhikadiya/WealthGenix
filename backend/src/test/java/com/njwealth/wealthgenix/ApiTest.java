package com.njwealth.wealthgenix;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = {"wealthgenix.leads-file=target/test-leads.jsonl", "wealthgenix.live-data=false"})
class ApiTest {
    @Autowired MockMvc mvc;

    @Test
    void riyaScores54WithHindiReport() throws Exception {
        mvc.perform(post("/api/v1/xray").contentType(MediaType.APPLICATION_JSON).content("{\"sampleId\":\"riya\",\"lang\":\"hi\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.analysis.score").value(54))
                .andExpect(jsonPath("$.ai.headline", containsString("54/100")))
                .andExpect(jsonPath("$.ai.lang").value("hi"))
                .andExpect(jsonPath("$.partner.name").value("Priya Shah"));
    }

    @Test
    void vikramScores67() throws Exception {
        mvc.perform(post("/api/v1/xray").contentType(MediaType.APPLICATION_JSON).content("{\"sampleId\":\"vikram\",\"lang\":\"gu\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.analysis.score").value(67))
                .andExpect(jsonPath("$.ai.insights.fixedIncome").isNotEmpty());
    }

    @Test
    void accountAggregatorMock() throws Exception {
        mvc.perform(post("/api/v1/xray").contentType(MediaType.APPLICATION_JSON).content("{\"aa\":true,\"explain\":false}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.input.name").value("Your portfolio"))
                .andExpect(jsonPath("$.analysis.totals.funds").value(6));
    }

    @Test
    void goalPlan() throws Exception {
        mvc.perform(post("/api/v1/goal").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"type\":\"education\",\"cost\":2500000,\"years\":10,\"inflation\":10,\"saved\":300000,\"sip\":15000,\"stepUp\":10,\"risk\":\"moderate\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.needSip").value(18200)).andExpect(jsonPath("$.equity").value(70))
                .andExpect(jsonPath("$.mix", hasSize(4)));
        mvc.perform(post("/api/v1/goal").contentType(MediaType.APPLICATION_JSON).content("{\"type\":\"car\"}")).andExpect(status().isBadRequest());
    }

    @Test
    void chatAnswersOffline() throws Exception {
        String a = mvc.perform(post("/api/v1/xray").contentType(MediaType.APPLICATION_JSON).content("{\"sampleId\":\"riya\",\"explain\":false}"))
                .andReturn().getResponse().getContentAsString();
        String analysis = a.substring(a.indexOf("\"analysis\":") + 11, a.indexOf(",\"ai\":"));
        mvc.perform(post("/api/v1/chat").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"analysis\":" + analysis + ",\"messages\":[{\"role\":\"user\",\"content\":\"How do my funds compare to Nifty 50?\"}]}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.reply", containsString("Nifty")));
        // A general question gets a general answer, never the investor's numbers.
        mvc.perform(post("/api/v1/chat").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"analysis\":" + analysis + ",\"messages\":[{\"role\":\"user\",\"content\":\"What is a mutual fund?\"}]}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.reply", containsString("pools money")))
                .andExpect(jsonPath("$.reply", not(containsString("54"))));
    }

    @Test
    void xrayCarriesFiredRules() throws Exception {
        mvc.perform(post("/api/v1/xray").contentType(MediaType.APPLICATION_JSON).content("{\"sampleId\":\"riya\",\"explain\":false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.analysis.rules.total").value(org.hamcrest.Matchers.greaterThan(100)))
                .andExpect(jsonPath("$.analysis.rules.triggered[0].id").value("OVL-01"));
    }

    @Test
    void sampleUploads() throws Exception {
        mvc.perform(post("/api/v1/statements/sample/cas")).andExpect(status().isOk())
                .andExpect(jsonPath("$.holdings", not(empty()))).andExpect(jsonPath("$.docs[0].status").value("ok"));
        mvc.perform(post("/api/v1/statements/sample/invalid").param("lang", "hi")).andExpect(status().isOk())
                .andExpect(jsonPath("$.docs[0].status").value("rejected")).andExpect(jsonPath("$.help.message").isNotEmpty())
                .andExpect(jsonPath("$.help.upload", hasSize(3)));
    }

    @Test
    void leadsAndBootstrap() throws Exception {
        mvc.perform(post("/api/v1/leads").contentType(MediaType.APPLICATION_JSON).content("{\"investor\":\"Riya Kapoor\",\"phone\":\"9876543210\",\"score\":54}"))
                .andExpect(status().isCreated());
        mvc.perform(get("/api/v1/leads")).andExpect(jsonPath("$.leads[0].investor").value("Riya Kapoor"));
        mvc.perform(get("/api/v1/bootstrap")).andExpect(jsonPath("$.samples").doesNotExist()).andExpect(jsonPath("$.funds", not(empty())));
    }

    @Test
    void rejectsEmptyPortfolio() throws Exception {
        mvc.perform(post("/api/v1/xray").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"input\":{\"name\":\"X\",\"goal\":{\"name\":\"G\",\"amount\":100,\"years\":2},\"holdings\":[]}}"))
                .andExpect(status().isBadRequest());
    }
}
