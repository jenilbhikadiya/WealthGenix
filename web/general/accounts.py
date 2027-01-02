"""Mobile OTP login and saved scans for the web site, served by shared/server/server.py.

Standard library only (SQLite). Same API as the Spring Boot backend in
backend/ (account/AuthService, scans/ScanService), so the site can move to a
separate backend later by setting XRAY_BACKEND_URL:

    POST   /api/v1/auth/otp      {mobile}            -> OTP sent (test login: fixed OTP, no SMS)
    POST   /api/v1/auth/verify   {mobile, otp}       -> {token, expiresAt, user}
    GET    /api/v1/auth/me       Bearer token        -> {user}
    POST   /api/v1/auth/logout   Bearer token        -> {ok}
    GET    /api/v1/scans                             -> {scans: [summary]} newest first
    POST   /api/v1/scans/match   {input}             -> {fingerprint, scan: summary | null}
    POST   /api/v1/scans         {input, result, source, lang} -> summary (same portfolio = same row)
    GET    /api/v1/scans/{id}                        -> summary + input + result (no engine or AI run)
    DELETE /api/v1/scans/{id}                        -> {ok}

Errors come back as {"error": "..."} with the right HTTP status.

Two ways to log in:
- With an SMS gateway (XRAY_SMS_URL) every Indian mobile can log in with a random
  6-digit OTP sent by SMS.
- A test login, only when XRAY_DEMO_MOBILE and XRAY_DEMO_OTP are both set: one
  shared user with a fixed OTP and no SMS. For testing only, because everybody
  who uses it sees the same saved scans.
With neither, nobody can log in: the site skips the login and saves no scans.
Saved scans are deleted XRAY_SCAN_DAYS (default 30) days after the scan, as the
consent screen promises.

A verified OTP returns a random bearer token; only its SHA-256 is stored. Data lives in XRAY_DB_FILE
(default web/data/wealthgenix.db). Portfolio data never leaves this server.
"""
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
import urllib.request
import uuid
from datetime import datetime, timedelta, timezone
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # web/

MAX_TRIES = 5
OTP_TTL = timedelta(minutes=5)
OTP_GAP = 30          # seconds before the same mobile can ask for another SMS
OTP_PER_HOUR = 6      # SMS per mobile per hour
SMS_TEXT = "{otp} is your NJ WealthGenix OTP. It is valid for 5 minutes. Do not share it with anyone."
MAX_JSON = 4 * 1024 * 1024
SOURCES = {"aa", "upload", "manual", "sample", "family", "ewealth", "other"}
IGNORED = {"avatar", "id", "name", "tagline", "sampleLabel"}  # display-only: a new name is not a new portfolio
SUMMARY = "id, fingerprint, source, title, score, grade, portfolio_value, holdings, lang, ai_source, created_at, opened_at"


def login_available():
    """True when an OTP can reach somebody: an SMS gateway or the test login."""
    env = lambda k: os.environ.get(k, "").strip()  # noqa: E731
    return bool(env("XRAY_SMS_URL") or (normalise(env("XRAY_DEMO_MOBILE")) and env("XRAY_DEMO_OTP")))


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def now():
    return datetime.now(timezone.utc)


def iso(dt):
    return dt.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def sha256(s):
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def normalise(mobile):
    """'+91 98765-43210' -> '9876543210'; None when it is not a 10-digit Indian mobile."""
    if mobile is None:
        return None
    d = re.sub(r"\D", "", str(mobile))
    if len(d) == 12 and d.startswith("91"):
        d = d[2:]
    if len(d) == 11 and d.startswith("0"):
        d = d[1:]
    return d if re.fullmatch(r"[6-9]\d{9}", d) else None


def mask(mobile):
    return mobile if not mobile or len(mobile) < 4 else "+91 ••••••" + mobile[-4:]


# ---------------------------------------------------------------- SMS
def send_sms(mobile, otp):
    """POST the OTP to NJ's SMS gateway (or a small adapter in front of it):
    {"mobile": "91XXXXXXXXXX", "otp": "123456", "message": "..."} with the key as
    a bearer token. Any 2xx answer means it was accepted."""
    env = os.environ.get
    text = (env("XRAY_SMS_TEXT") or SMS_TEXT).replace("{otp}", otp)
    headers = {"Content-Type": "application/json"}
    if env("XRAY_SMS_API_KEY"):
        headers["Authorization"] = "Bearer " + env("XRAY_SMS_API_KEY")
    req = urllib.request.Request(env("XRAY_SMS_URL"), method="POST", headers=headers,
                                 data=json.dumps({"mobile": "91" + mobile, "otp": otp, "message": text}).encode())
    with urllib.request.urlopen(req, timeout=10) as r:
        r.read(2000)


# ---------------------------------------------------------------- fingerprint
def _quote(s):
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def _number(d):
    d = d.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP).normalize()
    if d == 0:
        return "0"
    return format(d, "f")


def canonical(o, top=False):
    """Same rule as backend scans/Fingerprint.java: keys sorted, lists sorted,
    text trimmed and lower-cased, numbers rounded to 2 decimals, empty values,
    '_' keys and display-only top-level fields dropped."""
    if o is None:
        return ""
    if isinstance(o, dict):
        parts = {}
        for k, v in o.items():
            k = str(k)
            if k.startswith("_") or (top and k in IGNORED):
                continue
            v = canonical(v)
            if v:
                parts[k] = v
        return "{" + "".join(f"{_quote(k)}:{parts[k]}," for k in sorted(parts)) + "}"
    if isinstance(o, (list, tuple)):
        items = sorted(v for v in (canonical(x) for x in o) if v)
        return "[" + ",".join(items) + "]"
    if isinstance(o, bool):
        return "true" if o else "false"
    if isinstance(o, (int, float)):
        try:
            return _number(Decimal(str(o)))
        except InvalidOperation:  # nan / inf
            return _quote(str(o).lower())
    s = re.sub(r"\s+", " ", str(o).strip()).lower()
    if not s:
        return ""
    if re.fullmatch(r"-?\d+(\.\d+)?", s):  # numbers typed as text ("200000") match numbers
        return _number(Decimal(s))
    return _quote(s)


def fingerprint(portfolio):
    return sha256(canonical(portfolio, top=True))


# ---------------------------------------------------------------- store
class Store:
    @staticmethod
    def default_path():
        p = Path(os.environ.get("XRAY_DB_FILE") or ROOT / "data" / "wealthgenix.db")
        return p if p.is_absolute() else ROOT / p

    def __init__(self, path=None, demo_mobile=None, demo_otp=None, demo_name=None, session_days=None, sms=None, scan_days=None):
        env = os.environ.get
        self.path = Path(path) if path else self.default_path()
        self.sms = sms or (send_sms if env("XRAY_SMS_URL", "").strip() else None)
        self.demo_mobile = normalise(demo_mobile or env("XRAY_DEMO_MOBILE"))
        self.demo_otp = str(demo_otp or env("XRAY_DEMO_OTP", "")).strip()
        if not self.demo_otp:
            self.demo_mobile = None
        self.demo_name = demo_name or env("XRAY_DEMO_NAME", "Test investor")
        self.session_ttl = timedelta(days=max(1, int(session_days or env("XRAY_SESSION_DAYS", "30"))))
        self.scan_ttl = timedelta(days=int(scan_days or env("XRAY_SCAN_DAYS", "30")))  # 0 = keep until deleted
        self.pending = {}  # mobile -> (expires, tries, otp); in memory like the backend
        self.sent = {}     # mobile -> times of the last OTP texts
        self.purged = 0.0
        self.lock = threading.Lock()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.db() as c:
            c.executescript("""
                CREATE TABLE IF NOT EXISTS app_user (
                    id INTEGER PRIMARY KEY AUTOINCREMENT, mobile TEXT NOT NULL UNIQUE, name TEXT, created_at TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS app_session (
                    token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
                    created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS portfolio_scan (
                    id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES app_user(id) ON DELETE CASCADE,
                    fingerprint TEXT NOT NULL, source TEXT NOT NULL, title TEXT, score INTEGER, grade TEXT,
                    portfolio_value REAL, holdings INTEGER, lang TEXT, ai_source TEXT,
                    input_json TEXT NOT NULL, result_json TEXT NOT NULL, created_at TEXT NOT NULL, opened_at TEXT);
                CREATE INDEX IF NOT EXISTS ix_scan_user_fp ON portfolio_scan (user_id, fingerprint);
                CREATE INDEX IF NOT EXISTS ix_scan_user_created ON portfolio_scan (user_id, created_at);
            """)

    def db(self):
        c = sqlite3.connect(self.path, timeout=10)
        c.row_factory = sqlite3.Row
        c.execute("PRAGMA foreign_keys = ON")
        return _Conn(c)

    # ------------------------------------------------------------ auth
    def send_otp(self, raw_mobile):
        mobile = normalise(raw_mobile)
        if mobile is None:
            raise ApiError(400, "Enter a valid 10-digit mobile number")
        demo = mobile == self.demo_mobile
        if not demo and not self.sms:
            raise ApiError(403, "This mobile number is not registered")
        otp = self.demo_otp if demo else f"{secrets.randbelow(10 ** 6):06d}"
        if not demo:
            self._sms_allowed(mobile)
            try:
                self.sms(mobile, otp)
            except (OSError, ValueError) as e:  # URLError and HTTPError are OSErrors
                sys.stderr.write(f"[accounts] SMS gateway failed: {e!r}\n")
                raise ApiError(502, "Could not send the OTP right now. Please try again in a minute") from e
        with self.lock:
            t = now()
            self.pending = {m: p for m, p in self.pending.items() if p[0] > t}
            self.pending[mobile] = (t + OTP_TTL, 0, otp)
        return {"ok": True, "sentTo": mask(mobile), "length": len(otp),
                "expiresInSeconds": int(OTP_TTL.total_seconds())}

    def _sms_allowed(self, mobile):
        t = time.monotonic()
        with self.lock:
            self.sent = {m: v for m, v in self.sent.items() if v[-1] > t - 3600}
            times = [x for x in self.sent.get(mobile, []) if x > t - 3600]
            if times and times[-1] > t - OTP_GAP:
                raise ApiError(429, "Please wait 30 seconds before asking for another OTP")
            if len(times) >= OTP_PER_HOUR:
                raise ApiError(429, "Too many OTP requests. Try again in an hour")
            self.sent[mobile] = times + [t]

    def describe(self):
        if self.sms:
            return "SMS OTP for every mobile" + (f", plus the test login {mask(self.demo_mobile)}" if self.demo_mobile else "")
        if self.demo_mobile:
            return "TEST login only, one shared user, no SMS (set XRAY_SMS_URL before real visitors use it)"
        return "off, scans are not saved (set XRAY_SMS_URL to send OTPs)"

    def verify(self, raw_mobile, otp):
        mobile = normalise(raw_mobile)
        if mobile is None:
            raise ApiError(400, "Enter a valid 10-digit mobile number")
        with self.lock:
            p = self.pending.get(mobile)
            if p is None or p[0] < now():
                self.pending.pop(mobile, None)
                raise ApiError(410, "OTP expired. Request a new one")
            code = re.sub(r"\D", "", str(otp or ""))
            if not hmac.compare_digest(code.encode(), p[2].encode()):
                tries = p[1] + 1
                if tries >= MAX_TRIES:
                    self.pending.pop(mobile, None)
                    raise ApiError(429, "Too many wrong attempts. Request a new OTP")
                self.pending[mobile] = (p[0], tries, p[2])
                raise ApiError(401, f"Wrong OTP. {MAX_TRIES - tries} attempts left")
            if mobile != self.demo_mobile:  # an OTP works once; the demo one is shared, so two people can log in together
                self.pending.pop(mobile, None)
        token = secrets.token_urlsafe(32)
        t, expires = now(), now() + self.session_ttl
        with self.db() as c:
            user = self._find_or_create(c, mobile)
            c.execute("INSERT INTO app_session (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                      (sha256(token), user["id"], iso(t), iso(expires)))
        return {"token": token, "expiresAt": iso(expires), "user": user}

    def _find_or_create(self, c, mobile):
        c.execute("INSERT OR IGNORE INTO app_user (mobile, name, created_at) VALUES (?, ?, ?)",
                  (mobile, self.demo_name if mobile == self.demo_mobile else None, iso(now())))
        r = c.execute("SELECT id, mobile, name FROM app_user WHERE mobile = ?", (mobile,)).fetchone()
        return {"id": r["id"], "mobile": r["mobile"], "masked": mask(r["mobile"]), "name": r["name"]}

    @staticmethod
    def _token(authorization):
        return re.sub(r"(?i)^Bearer\s+", "", authorization or "").strip()

    def require(self, authorization):
        """The user behind an 'Authorization: Bearer ...' header, or 401."""
        token = self._token(authorization)
        if not token:
            raise ApiError(401, "Log in first")
        with self.db() as c:
            r = c.execute("SELECT u.id, u.mobile, u.name FROM app_session s JOIN app_user u ON u.id = s.user_id "
                          "WHERE s.token_hash = ? AND s.expires_at > ?", (sha256(token), iso(now()))).fetchone()
        if r is None:
            raise ApiError(401, "Session expired. Log in again")
        return {"id": r["id"], "mobile": r["mobile"], "masked": mask(r["mobile"]), "name": r["name"]}

    def forget(self, user):
        """Delete the user with every session and saved scan (ON DELETE CASCADE)."""
        if user["mobile"] == self.demo_mobile:  # the test login is shared: clear nothing other testers use
            raise ApiError(403, "The test login can't be deleted")
        with self.db() as c:
            c.execute("DELETE FROM app_user WHERE id = ?", (user["id"],))
        return {"ok": True}

    def logout(self, authorization):
        token = self._token(authorization)
        with self.db() as c:
            if token:
                c.execute("DELETE FROM app_session WHERE token_hash = ?", (sha256(token),))
            c.execute("DELETE FROM app_session WHERE expires_at < ?", (iso(now()),))
        return {"ok": True}

    # ------------------------------------------------------------ scans
    def purge(self):
        """Delete scans past their keeping time and expired sessions (at most once an hour)."""
        t = time.monotonic()
        if self.purged and t - self.purged < 3600:
            return
        self.purged = t
        with self.db() as c:
            if self.scan_ttl:
                c.execute("DELETE FROM portfolio_scan WHERE created_at < ?", (iso(now() - self.scan_ttl),))
            c.execute("DELETE FROM app_session WHERE expires_at < ?", (iso(now()),))

    @staticmethod
    def _summary(r):
        return {"id": r["id"], "fingerprint": r["fingerprint"], "source": r["source"], "title": r["title"],
                "score": r["score"], "grade": r["grade"], "value": r["portfolio_value"], "holdings": r["holdings"],
                "lang": r["lang"], "aiSource": r["ai_source"], "createdAt": r["created_at"], "openedAt": r["opened_at"]}

    def list(self, user):
        with self.db() as c:
            rows = c.execute(f"SELECT {SUMMARY} FROM portfolio_scan WHERE user_id = ? ORDER BY created_at DESC LIMIT 100",
                             (user["id"],)).fetchall()
        return [self._summary(r) for r in rows]

    def _match(self, c, user, fp):
        r = c.execute(f"SELECT {SUMMARY} FROM portfolio_scan WHERE user_id = ? AND fingerprint = ? "
                      "ORDER BY created_at DESC LIMIT 1", (user["id"], fp)).fetchone()
        return self._summary(r) if r else None

    def match(self, user, portfolio):
        if not isinstance(portfolio, dict):
            raise ApiError(400, "input is required")
        fp = fingerprint(portfolio)
        with self.db() as c:
            return {"fingerprint": fp, "scan": self._match(c, user, fp)}

    def get(self, user, scan_id):
        with self.db() as c:
            r = c.execute(f"SELECT {SUMMARY}, input_json, result_json FROM portfolio_scan WHERE user_id = ? AND id = ?",
                          (user["id"], scan_id)).fetchone()
            if r is None:
                raise ApiError(404, "Scan not found")
            opened = iso(now())
            c.execute("UPDATE portfolio_scan SET opened_at = ? WHERE id = ?", (opened, scan_id))
        scan = self._summary(r)
        scan["input"] = json.loads(r["input_json"])
        scan["result"] = json.loads(r["result_json"])
        scan["openedAt"] = opened
        return scan

    def save(self, user, body):
        portfolio, result = body.get("input"), body.get("result")
        if not isinstance(portfolio, dict) or not isinstance(result, dict):
            raise ApiError(400, "input and result are required")
        holdings = portfolio.get("holdings")
        if not isinstance(holdings, list) or not holdings:
            raise ApiError(400, "input.holdings is empty")
        input_json = json.dumps(portfolio, ensure_ascii=False)
        result_json = json.dumps(result, ensure_ascii=False)
        if len(input_json) + len(result_json) > MAX_JSON:
            raise ApiError(413, "Scan is too large to save")

        d = lambda v: v if isinstance(v, dict) else {}  # noqa: E731
        num = lambda v: v if isinstance(v, (int, float)) and not isinstance(v, bool) else None  # noqa: E731
        cut = lambda v, n: None if v is None else str(v)[:n]  # noqa: E731
        analysis, ai = d(result.get("analysis")), d(result.get("ai"))
        investor, totals = d(analysis.get("investor")), d(analysis.get("totals"))
        fp = fingerprint(portfolio)
        source = str(body.get("source") or "other").lower()
        if source not in SOURCES:
            source = "other"
        name = investor.get("name", portfolio.get("name"))
        title = cut(name if name is not None else "My portfolio", 200)
        score = num(analysis.get("score"))
        score = int(score) if score is not None else None
        value = num(totals.get("value"))
        value = float(value) if value is not None else None
        grade, aisrc = cut(analysis.get("grade"), 40), cut(ai.get("source"), 20)
        lang = cut(body.get("lang", ai.get("lang")), 5)
        t = iso(now())
        with self.db() as c:
            found = self._match(c, user, fp)
            if found is None:
                c.execute("INSERT INTO portfolio_scan (id, user_id, fingerprint, source, title, score, grade, portfolio_value, "
                          "holdings, lang, ai_source, input_json, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                          (str(uuid.uuid4()), user["id"], fp, source, title, score, grade, value, len(holdings), lang, aisrc,
                           input_json, result_json, t))
            else:
                c.execute("UPDATE portfolio_scan SET source = ?, title = ?, score = ?, grade = ?, portfolio_value = ?, holdings = ?, "
                          "lang = ?, ai_source = ?, input_json = ?, result_json = ?, created_at = ? WHERE id = ?",
                          (source, title, score, grade, value, len(holdings), lang, aisrc, input_json, result_json, t, found["id"]))
            return self._match(c, user, fp)

    def delete(self, user, scan_id):
        with self.db() as c:
            n = c.execute("DELETE FROM portfolio_scan WHERE user_id = ? AND id = ?", (user["id"], scan_id)).rowcount
        if not n:
            raise ApiError(404, "Scan not found")
        return {"ok": True}

    # ------------------------------------------------------------ routing
    def handle(self, method, path, body, authorization):
        """(status, payload) for an /api/v1/auth or /api/v1/scans request, or None if the path is not ours."""
        try:
            if path.startswith("/api/v1/auth/"):
                op = path[len("/api/v1/auth/"):]
                if method == "POST" and op == "otp":
                    return 200, self.send_otp(body.get("mobile"))
                if method == "POST" and op == "verify":
                    return 200, self.verify(body.get("mobile"), body.get("otp"))
                if method == "GET" and op == "me":
                    return 200, {"user": self.require(authorization)}
                if method == "DELETE" and op == "me":
                    return 200, self.forget(self.require(authorization))
                if method == "POST" and op == "logout":
                    return 200, self.logout(authorization)
                return 404, {"error": "not found"}
            if path == "/api/v1/scans" or path.startswith("/api/v1/scans/"):
                rest = path[len("/api/v1/scans"):].strip("/")
                user = self.require(authorization)
                self.purge()
                if not rest:
                    if method == "GET":
                        return 200, {"scans": self.list(user)}
                    if method == "POST":
                        return 200, self.save(user, body)
                elif rest == "match" and method == "POST":
                    return 200, self.match(user, body.get("input"))
                elif "/" not in rest:
                    if method == "GET":
                        return 200, self.get(user, rest)
                    if method == "DELETE":
                        return 200, self.delete(user, rest)
                return 404, {"error": "not found"}
        except ApiError as e:
            return e.status, {"error": e.message}
        return None


class _Conn:
    """sqlite3 connection as a context manager that commits and always closes."""
    def __init__(self, c):
        self.c = c

    def __enter__(self):
        return self.c

    def __exit__(self, kind, *_):
        try:
            if kind is None:
                self.c.commit()
            else:
                self.c.rollback()
        finally:
            self.c.close()
