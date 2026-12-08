package com.njwealth.wealthgenix.leads;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Partner leads booked from the report ("Fix this with an NJ partner"), and
 * the live counters on the For-NJ screen. Leads are appended to a JSONL file
 * (same format as the website's leads.jsonl); swap for NJ's CRM in production.
 */
@Service
public class LeadService {
    private final ObjectMapper mapper;
    private final Path file;
    private final AtomicLong runs = new AtomicLong();
    private final AtomicLong aum = new AtomicLong();

    public LeadService(ObjectMapper mapper, @Value("${wealthgenix.leads-file:leads.jsonl}") String file) {
        this.mapper = mapper;
        this.file = Path.of(file);
    }

    public synchronized Map<String, Object> save(Map<String, Object> lead) throws IOException {
        Map<String, Object> l = new LinkedHashMap<>(lead);
        l.put("id", UUID.randomUUID().toString());
        l.put("received_at", LocalDateTime.now().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME).substring(0, 19));
        if (file.getParent() != null) Files.createDirectories(file.getParent());
        Files.writeString(file, mapper.writeValueAsString(l) + "\n", StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        return l;
    }

    public synchronized List<Map<String, Object>> list() throws IOException {
        if (!Files.exists(file)) return List.of();
        List<Map<String, Object>> out = new ArrayList<>();
        for (String line : Files.readAllLines(file, StandardCharsets.UTF_8)) {
            if (line.isBlank()) continue;
            try { out.add(mapper.readValue(line, new TypeReference<Map<String, Object>>() {})); } catch (Exception ignored) {}
        }
        Collections.reverse(out);
        return out;
    }

    public void countRun(double opportunity) { runs.incrementAndGet(); aum.addAndGet(Math.round(opportunity)); }

    public Map<String, Object> stats() throws IOException {
        return Map.of("runs", runs.get(), "leads", list().size(), "aum", aum.get());
    }
}
