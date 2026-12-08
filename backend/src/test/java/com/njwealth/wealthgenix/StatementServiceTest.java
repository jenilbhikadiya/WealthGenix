package com.njwealth.wealthgenix;

import com.njwealth.wealthgenix.statements.StatementService;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class StatementServiceTest {
    final StatementService svc = new StatementService();

    byte[] sample(String n) throws Exception { return Files.readAllBytes(Path.of("src/main/resources/samples", n)); }

    @Test
    @SuppressWarnings("unchecked")
    void readsSampleCas() throws Exception {
        Map<String, Object> r = svc.readMany(List.of(new StatementService.Upload("sample-cas.pdf", sample("sample-cas.pdf"))), "ABCDE1234F");
        List<Map<String, Object>> hs = (List<Map<String, Object>>) r.get("holdings");
        assertFalse(hs.isEmpty(), "holdings: " + r);
        assertEquals("ok", ((List<Map<String, Object>>) r.get("docs")).get(0).get("status"));
        System.out.println("CAS: " + r);
    }

    @Test
    @SuppressWarnings("unchecked")
    void asksForPassword() throws Exception {
        Map<String, Object> r = svc.readMany(List.of(new StatementService.Upload("sample-cas.pdf", sample("sample-cas.pdf"))), "");
        assertEquals("password", ((List<Map<String, Object>>) r.get("docs")).get(0).get("status"));
        r = svc.readMany(List.of(new StatementService.Upload("sample-cas.pdf", sample("sample-cas.pdf"))), "WRONG1234X");
        assertEquals("wrong-password", ((List<Map<String, Object>>) r.get("docs")).get(0).get("status"));
    }

    @Test
    @SuppressWarnings("unchecked")
    void rejectsNonStatement() throws Exception {
        Map<String, Object> r = svc.readMany(List.of(new StatementService.Upload("not-a-statement.pdf", sample("not-a-statement.pdf"))), "");
        Map<String, Object> d = ((List<Map<String, Object>>) r.get("docs")).get(0);
        assertEquals("rejected", d.get("status"));
        assertNotNull(d.get("kind"));
        System.out.println("rejected: " + d);
    }

    @Test
    @SuppressWarnings("unchecked")
    void readsMixedZip() throws Exception {
        Map<String, Object> r = svc.readMany(List.of(new StatementService.Upload("statements-mixed.zip", sample("statements-mixed.zip"))), "ABCDE1234F");
        List<Map<String, Object>> docs = (List<Map<String, Object>>) r.get("docs");
        System.out.println("zip docs: " + docs);
        assertTrue(docs.size() >= 2);
        assertTrue(docs.stream().anyMatch(d -> "ok".equals(d.get("status"))));
        assertTrue(docs.stream().anyMatch(d -> !"ok".equals(d.get("status"))));
    }
}
