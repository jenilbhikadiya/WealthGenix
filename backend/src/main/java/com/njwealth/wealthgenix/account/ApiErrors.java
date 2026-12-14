package com.njwealth.wealthgenix.account;

import com.njwealth.wealthgenix.scans.ScanController;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;

import java.util.Map;

/** Login and saved-scan errors come back as {"error": "..."} with the right status, so apps can show the message. */
@RestControllerAdvice(assignableTypes = {AuthController.class, ScanController.class})
public class ApiErrors {
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, Object>> status(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(Map.of("error", e.getReason() == null ? "Request failed" : e.getReason()));
    }
}
