package com.njwealth.wealthgenix.account;

import org.springframework.http.HttpHeaders;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

/**
 * Mobile OTP login for the web and mobile apps.
 *   POST /api/v1/auth/otp     {mobile}          → OTP "sent" (demo: fixed OTP, no SMS)
 *   POST /api/v1/auth/verify  {mobile, otp}     → {token, user}
 *   GET  /api/v1/auth/me      Bearer token      → user
 *   POST /api/v1/auth/logout  Bearer token
 */
@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    private final AuthService auth;

    public AuthController(AuthService auth) {
        this.auth = auth;
    }

    @PostMapping("/otp")
    public Map<String, Object> otp(@RequestBody Map<String, Object> body) {
        return auth.sendOtp(str(body.get("mobile")));
    }

    @PostMapping("/verify")
    public Map<String, Object> verify(@RequestBody Map<String, Object> body) {
        return auth.verify(str(body.get("mobile")), str(body.get("otp")));
    }

    @GetMapping("/me")
    public Map<String, Object> me(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        return Map.of("user", auth.require(authorization).json());
    }

    @PostMapping("/logout")
    public Map<String, Object> logout(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        auth.logout(authorization);
        return Map.of("ok", true);
    }

    static String str(Object o) {
        return o == null ? null : String.valueOf(o);
    }
}
