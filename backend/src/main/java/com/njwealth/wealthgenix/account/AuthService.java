package com.njwealth.wealthgenix.account;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Mobile OTP login. For now there is one static demo user (mobile and OTP
 * from wealthgenix.auth.*) and no SMS is sent; swap {@link #sendOtp} for an
 * SMS gateway later. A verified OTP returns a random bearer token; only its
 * SHA-256 is stored.
 */
@Service
public class AuthService {
    public record User(long id, String mobile, String name) {
        public Map<String, Object> json() {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("mobile", mobile);
            m.put("masked", mask(mobile));
            m.put("name", name);
            return m;
        }
    }

    static final int MAX_TRIES = 5;
    static final Duration OTP_TTL = Duration.ofMinutes(5);
    private record Pending(Instant expires, int tries) {}

    private final JdbcClient db;
    private final String demoMobile, demoOtp, demoName;
    private final Duration sessionTtl;
    private final Map<String, Pending> pending = new ConcurrentHashMap<>();
    private final SecureRandom random = new SecureRandom();

    public AuthService(JdbcClient db,
                       @Value("${wealthgenix.auth.demo-mobile:9876543210}") String demoMobile,
                       @Value("${wealthgenix.auth.demo-otp:1234}") String demoOtp,
                       @Value("${wealthgenix.auth.demo-name:Demo investor}") String demoName,
                       @Value("${wealthgenix.auth.session-days:30}") int sessionDays) {
        this.db = db;
        this.demoMobile = normalise(demoMobile);
        this.demoOtp = demoOtp.trim();
        this.demoName = demoName;
        this.sessionTtl = Duration.ofDays(Math.max(1, sessionDays));
    }

    /** "+91 98765-43210" → "9876543210"; null when it is not a 10-digit Indian mobile. */
    public static String normalise(String mobile) {
        if (mobile == null) return null;
        String d = mobile.replaceAll("\\D", "");
        if (d.length() == 12 && d.startsWith("91")) d = d.substring(2);
        if (d.length() == 11 && d.startsWith("0")) d = d.substring(1);
        return d.matches("[6-9]\\d{9}") ? d : null;
    }

    static String mask(String mobile) {
        return mobile == null || mobile.length() < 4 ? mobile : "+91 ••••••" + mobile.substring(mobile.length() - 4);
    }

    /** Step 1: "send" an OTP. Only registered (for now: the demo) numbers get one. */
    public Map<String, Object> sendOtp(String rawMobile) {
        String mobile = normalise(rawMobile);
        if (mobile == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid 10-digit mobile number");
        if (!mobile.equals(demoMobile))
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "This mobile number is not registered");
        pending.put(mobile, new Pending(Instant.now().plus(OTP_TTL), 0));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("ok", true);
        out.put("sentTo", mask(mobile));
        out.put("length", demoOtp.length());
        out.put("expiresInSeconds", OTP_TTL.toSeconds());
        return out;
    }

    /** Step 2: check the OTP and open a session. */
    public Map<String, Object> verify(String rawMobile, String otp) {
        String mobile = normalise(rawMobile);
        if (mobile == null) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a valid 10-digit mobile number");
        Pending p = pending.get(mobile);
        if (p == null || p.expires().isBefore(Instant.now())) {
            pending.remove(mobile);
            throw new ResponseStatusException(HttpStatus.GONE, "OTP expired. Request a new one");
        }
        String code = otp == null ? "" : otp.replaceAll("\\D", "");
        if (!MessageDigest.isEqual(code.getBytes(StandardCharsets.UTF_8), demoOtp.getBytes(StandardCharsets.UTF_8))) {
            int tries = p.tries() + 1;
            if (tries >= MAX_TRIES) {
                pending.remove(mobile);
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many wrong attempts. Request a new OTP");
            }
            pending.put(mobile, new Pending(p.expires(), tries));
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Wrong OTP. " + (MAX_TRIES - tries) + " attempts left");
        }
        pending.remove(mobile);
        User user = findOrCreate(mobile);
        byte[] raw = new byte[32];
        random.nextBytes(raw);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(raw);
        Instant now = Instant.now(), expires = now.plus(sessionTtl);
        db.sql("INSERT INTO app_session (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
                .params(sha256(token), user.id(), Timestamp.from(now), Timestamp.from(expires)).update();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("token", token);
        out.put("expiresAt", expires.toString());
        out.put("user", user.json());
        return out;
    }

    /** The user behind an "Authorization: Bearer …" header, or 401. */
    public User require(String authorization) {
        String token = authorization == null ? "" : authorization.replaceFirst("(?i)^Bearer\\s+", "").trim();
        if (token.isEmpty()) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Log in first");
        return db.sql("SELECT u.id, u.mobile, u.name FROM app_session s JOIN app_user u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?")
                .params(sha256(token), Timestamp.from(Instant.now()))
                .query((rs, i) -> new User(rs.getLong(1), rs.getString(2), rs.getString(3)))
                .optional()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Session expired. Log in again"));
    }

    public void logout(String authorization) {
        String token = authorization == null ? "" : authorization.replaceFirst("(?i)^Bearer\\s+", "").trim();
        if (!token.isEmpty()) db.sql("DELETE FROM app_session WHERE token_hash = ?").param(sha256(token)).update();
        db.sql("DELETE FROM app_session WHERE expires_at < ?").param(Timestamp.from(Instant.now())).update();
    }

    private synchronized User findOrCreate(String mobile) {
        Optional<User> u = db.sql("SELECT id, mobile, name FROM app_user WHERE mobile = ?").param(mobile)
                .query((rs, i) -> new User(rs.getLong(1), rs.getString(2), rs.getString(3))).optional();
        if (u.isPresent()) return u.get();
        db.sql("INSERT INTO app_user (mobile, name, created_at) VALUES (?, ?, ?)")
                .params(mobile, mobile.equals(demoMobile) ? demoName : null, Timestamp.from(Instant.now())).update();
        return findOrCreate(mobile);
    }

    public static String sha256(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
