package com.njwealth.wealthgenix.scans;

import com.njwealth.wealthgenix.account.AuthService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.*;

/**
 * Saved portfolio scans of the logged-in user (Bearer token from /auth/verify).
 *   GET    /api/v1/scans          → {scans: [summary]} newest first
 *   POST   /api/v1/scans/match    {input}                          → {fingerprint, scan: summary | null}
 *   POST   /api/v1/scans          {input, result, source, lang}    → summary (same portfolio = same row, updated)
 *   GET    /api/v1/scans/{id}     → summary + input + result (no engine or AI run)
 *   DELETE /api/v1/scans/{id}
 * source: aa | upload | manual | sample | family | ewealth | other.
 */
@RestController
@RequestMapping("/api/v1/scans")
public class ScanController {
    private final AuthService auth;
    private final ScanService scans;

    public ScanController(AuthService auth, ScanService scans) {
        this.auth = auth;
        this.scans = scans;
    }

    @GetMapping
    public Map<String, Object> list(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        return Map.of("scans", scans.list(auth.require(authorization)));
    }

    @SuppressWarnings("unchecked")
    @PostMapping("/match")
    public Map<String, Object> match(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
                                     @RequestBody Map<String, Object> body) {
        AuthService.User user = auth.require(authorization);
        if (!(body.get("input") instanceof Map<?, ?> input)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "input is required");
        String fp = Fingerprint.of((Map<String, Object>) input);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("fingerprint", fp);
        out.put("scan", scans.match(user, fp).orElse(null));
        return out;
    }

    @PostMapping
    public Map<String, Object> save(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
                                    @RequestBody Map<String, Object> body) {
        return scans.save(auth.require(authorization), body);
    }

    @GetMapping("/{id}")
    public Map<String, Object> get(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
                                   @PathVariable String id) {
        return scans.get(auth.require(authorization), id);
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization,
                                      @PathVariable String id) {
        if (!scans.delete(auth.require(authorization), id)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Scan not found");
        return Map.of("ok", true);
    }
}
