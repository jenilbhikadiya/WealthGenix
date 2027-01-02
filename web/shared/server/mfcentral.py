"""Live MF Central connection: an investor's own mutual fund holdings, with their approval.

Used by the General app, server.py (/api/mfc/start, /api/mfc/verify). The flow is the one of NJ's
Java integration (ewaportfoliows):

    1. token     POST {base}/oauth/token, Basic clientId:clientSecret, password grant
    2. request   POST newCasRequest {pan, mobile, redirectUrl, ...} -> {reqId, otpRef}
    3. approval  the investor opens MF Central's own page (page_url), proves who they are
                 there and gets a QR code file; MF Central sends them back to redirectUrl
    4. holdings  POST validateQRCode {reqId, clientRefNo, qrCode: the file in base64}
                 -> summary + transactions of every folio

Every API body is {"request": AES(json), "signature": detached RS256 JWS}, and every
answer is {"response": ..., "signature": ...}: the signature is checked first, then
the answer is decrypted. A 401 fetches a new token and retries once.

Secrets come from mfc.lock (encrypted; the server asks for its password at start), or from
the environment / .env (XRAY_MFC_*) or keys/uat.env with the two key files. PAN, mobile, QR code and holdings are never logged.
Without the settings the site simply has no MF Central option: there is no mock.

Needs the `cryptography` package (pip install -r requirements.txt).

    python3 shared/server/mfcentral.py check    # AI server, web search, and MF Central's keys and a real token
    python3 shared/server/mfcentral.py lock     # puts the keys folder into mfc.lock, encrypted with a password
    python3 shared/server/mfcentral.py try      # one real fetch in the terminal; prints field names, never values
"""
import base64
import binascii
import hashlib
import json
import os
import re
import secrets
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from datetime import date, datetime
from pathlib import Path

try:
    from cryptography.exceptions import InvalidSignature, InvalidTag
    from cryptography.hazmat.primitives import hashes, padding, serialization
    from cryptography.hazmat.primitives.asymmetric import padding as rsa_padding, rsa
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    HAVE_CRYPTO = True
except ImportError:
    HAVE_CRYPTO = False

ROOT = Path(__file__).resolve().parents[2]  # web/: mfc.lock, keys/, .env
# MF Central's test service only, for now (jenil, 2027-01-02): a wrong login on production could
# lock NJ's account. Production is services.mfcentral.com and mfc-cas.mfcentral.com with its own
# login, keys and mfc.lock values; change these three lines together with the lock.
ENV = "uat"
HOST = "https://uatservices.mfcentral.com"
PAGE = "https://mfc-cas-uat.mfcentral.com"  # where the investor approves
REQUIRED = ("XRAY_MFC_CLIENT_ID", "XRAY_MFC_CLIENT_SECRET", "XRAY_MFC_USERNAME", "XRAY_MFC_PASSWORD",
            "XRAY_MFC_ENCRYPTION_KEY", "XRAY_MFC_AES_IV", "XRAY_MFC_URL_KEY", "XRAY_MFC_PRIVATE_KEY_FILE", "XRAY_MFC_PUBLIC_KEY_FILE")
SESSION_TTL = 1800    # seconds to approve on MF Central and bring the QR code back
MAX_TRIES = 10        # QR codes per request
PER_HOUR = 5          # requests per mobile and per PAN, per hour
MAX_QR = 4 * 1024 * 1024
QR_FILES = (b"\x89PNG", b"\xff\xd8\xff", b"%PDF", b"GIF8", b"RIFF", b"BM")  # PNG, JPEG, PDF, GIF, WebP, BMP
MAX_ANSWER = 30 * 1024 * 1024
PAN = re.compile(r"[A-Z]{5}\d{4}[A-Z]")


class MfcError(Exception):
    """message is safe to show to the visitor; detail goes to the server log. problem is
    MF Central's own error text, for the code only."""
    def __init__(self, status, message, detail="", problem=""):
        super().__init__(message)
        self.status, self.message, self.detail, self.problem = status, message, detail, problem


LOCK = ROOT / "mfc.lock"
_unlocked = {}  # settings from mfc.lock, in memory only


def _env(name, default=""):
    return os.environ.get(name, "").strip() or _unlocked.get(name, default)


# ---------------------------------------------------------------- the locked settings file
def _lock_key(password, salt, n):
    return hashlib.scrypt(password.strip().encode(), salt=salt, n=n, r=8, p=1, maxmem=256 * 1024 * 1024, dklen=32)


def lock(settings, password):
    """All settings and keys as one encrypted text: scrypt (slow to guess) + AES-256-GCM."""
    salt, nonce, n = secrets.token_bytes(16), secrets.token_bytes(12), 2 ** 17
    sealed = AESGCM(_lock_key(password, salt, n)).encrypt(nonce, json.dumps(settings).encode(), b"mfc.lock v1")
    return json.dumps({"v": 1, "kdf": "scrypt", "n": n, "salt": salt.hex(), "nonce": nonce.hex(),
                       "data": base64.b64encode(sealed).decode()}, indent=1) + "\n"


def unlock(text, password):
    """The settings, or None when the password is wrong or the file was changed."""
    j = json.loads(text)
    if j["n"] != 2 ** 17:
        raise ValueError("mfc.lock has an unknown format")
    key = _lock_key(password, bytes.fromhex(j["salt"]), j["n"])
    try:
        return json.loads(AESGCM(key).decrypt(bytes.fromhex(j["nonce"]), base64.b64decode(j["data"]), b"mfc.lock v1"))
    except InvalidTag:
        return None


# The rest of the site's secrets in the same file, a group at a time: a group is used only
# when its first setting is empty (or still the old example) in the environment and .env.
GROUPS = (("XRAY_LLM_BASE_URL", "XRAY_LLM_API_KEY", "XRAY_LLM_MODEL"), ("XRAY_SEARCH_PROVIDER", "XRAY_SEARCH_API_KEY"))


def _unset(name):
    v = os.environ.get(name, "").strip()
    return not v or "your-qwen-host.example.com" in v


def open_lock(path=LOCK, ask=None):
    """Ask for the password of mfc.lock when the server starts: MF Central, the AI server and
    web search. Skipped when everything is already set up. For a start with nobody at the
    keyboard the password comes from XRAY_MFC_LOCK_PASSWORD; without it the site runs without them."""
    groups = [g for g in GROUPS if _unset(g[0])]
    done = configured() or _env("XRAY_MFC_ENV").lower() == "off"
    if (done and not groups) or not path.is_file() or not HAVE_CRYPTO:
        return
    given = os.environ.pop("XRAY_MFC_LOCK_PASSWORD", "")
    if ask is None:
        if not given and not sys.stdin.isatty():
            return print("The keys in mfc.lock stay locked: start the server in a terminal, or set XRAY_MFC_LOCK_PASSWORD")
        from getpass import getpass
        ask = getpass
    for left in (2, 1, 0):
        password = given or ask("Password for the locked keys (Enter = start without MF Central, AI and web search): ")
        if not password.strip():
            return
        found = unlock(path.read_text(encoding="utf-8"), password)
        if found is not None:
            _unlocked.clear()
            _unlocked.update(found.get(ENV, {}))
            for g in groups:
                example = bool(os.environ.get(g[0], "").strip())  # a copied .env.example: none of it is real
                if found.get("site", {}).get(g[0]):
                    os.environ.update({k: found["site"][k] for k in g if k in found["site"]
                                       and (example or not os.environ.get(k, "").strip())})
            return
        if given:
            break
        print(f"Wrong password. {left} tries left" if left else "Wrong password.")
    sys.exit("The keys stay locked, so the server was not started.")


def _read_env(f):
    return dict(line.strip().split("=", 1) for line in f.read_text(encoding="utf-8").splitlines() if line.startswith("XRAY_") and "=" in line)


def lock_keys_folder():
    """keys/uat.env with its key files -> {"uat": {...}}, keys/site.env (AI, search) -> {"site": {...}}"""
    out, mfc, site = {}, ROOT / "keys" / f"{ENV}.env", ROOT / "keys" / "site.env"
    if mfc.is_file():
        out[ENV] = _read_env(mfc)
        for k in ("XRAY_MFC_PRIVATE_KEY_FILE", "XRAY_MFC_PUBLIC_KEY_FILE"):
            out[ENV][k] = (ROOT / out[ENV][k]).read_text(encoding="utf-8").strip()  # the key itself
    if site.is_file():
        out["site"] = _read_env(site)
    return out


def load_settings(path=None):
    """Fill the XRAY_MFC_ values that are not set (or empty) from
    keys/uat.env. The keys folder is git-ignored and never served."""
    path = Path(path or ROOT / "keys" / f"{ENV}.env")
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        k, eq, v = line.strip().partition("=")
        if eq and k.startswith("XRAY_MFC_") and not _env(k):
            os.environ[k] = v.strip()


def missing():
    """What is still needed before MF Central can be used (names only)."""
    if _env("XRAY_MFC_ENV").lower() == "off":
        return ["XRAY_MFC_ENV is off"]
    out = [k for k in REQUIRED if not _env(k)]
    return out if HAVE_CRYPTO else out + ["the cryptography package (pip install -r requirements.txt)"]


def configured():
    return not missing()


def base_url():
    return _env("XRAY_MFC_BASE_URL", HOST).rstrip("/")


def page_base():
    return _env("XRAY_MFC_PAGE_URL", PAGE).rstrip("/")


def describe():
    gone = missing()
    if gone:
        return "off, the site does not offer it (missing: " + ", ".join(gone) + ")"
    try:
        client()
    except Exception as e:  # noqa: BLE001 - say what is wrong with the settings at start-up
        return f"settings are not usable: {e}"
    return f"{'test server' if base_url() == HOST else 'live'} at {base_url()}"


def scrub(text):
    """Log text without PANs, phone numbers, OTPs or e-mail addresses."""
    text = re.sub(r"(?i)[A-Z]{5}\d{4}[A-Z]", "[PAN]", str(text))
    text = re.sub(r"\S+@\S+", "[email]", text)
    return re.sub(r"\d{4,}", "[number]", text)[:300]


# ---------------------------------------------------------------- encryption and signature
def b64u(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def unb64(text):
    """Base64 in either alphabet, with or without padding."""
    s = re.sub(r"\s", "", text).replace("-", "+").replace("_", "/").rstrip("=")
    return base64.b64decode(s + "=" * (-len(s) % 4), validate=True)


def aes_key(secret):
    """The first 32 characters of the SHA-256 hash written in hex (confirmed with MF Central's test service)."""
    return hashlib.sha256(secret.encode()).hexdigest()[:32].encode()


def encrypt(text, key, iv):
    pad = padding.PKCS7(128).padder()
    enc = Cipher(algorithms.AES(key), modes.CBC(iv)).encryptor()
    return base64.urlsafe_b64encode(enc.update(pad.update(text.encode()) + pad.finalize()) + enc.finalize()).decode()


def page_url(values, key, base):
    """MF Central's page for one request: the values in AES-256-CBC with the URL key as it
    is and a new IV, written as hex(iv):hex(text). Nothing of it is readable in the address."""
    iv, pad = secrets.token_bytes(16), padding.PKCS7(128).padder()
    enc = Cipher(algorithms.AES(key), modes.CBC(iv)).encryptor()
    text = pad.update(json.dumps(values, separators=(",", ":")).encode()) + pad.finalize()
    return f"{base}/api/auth/start?data={iv.hex()}%3A{(enc.update(text) + enc.finalize()).hex()}"


def decrypt(text, key, iv):
    dec = Cipher(algorithms.AES(key), modes.CBC(iv)).decryptor()
    unpad = padding.PKCS7(128).unpadder()
    return (unpad.update(dec.update(unb64(text)) + dec.finalize()) + unpad.finalize()).decode("utf-8")


def load_key(path, private):
    """(key, kid) from a JWKS file like NJ's .njl files, one JWK, or a PEM file (or that text itself)."""
    raw = path.strip()
    if not raw.startswith(("{", "-----")):
        p = Path(path)
        raw = (p if p.is_absolute() else ROOT / p).read_text(encoding="utf-8").strip()
    if raw.startswith("-----"):
        data = raw.encode()
        return (serialization.load_pem_private_key(data, None) if private else serialization.load_pem_public_key(data)), None
    jwk = json.loads(raw)
    jwk = jwk["keys"][0] if "keys" in jwk else jwk
    n = {k: int.from_bytes(unb64(jwk[k]), "big") for k in ("n", "e", "d", "p", "q", "dp", "dq", "qi") if k in jwk}
    public = rsa.RSAPublicNumbers(n["e"], n["n"])
    if not private:
        return public.public_key(), jwk.get("kid")
    return rsa.RSAPrivateNumbers(n["p"], n["q"], n["d"], n["dp"], n["dq"], n["qi"], public).private_key(), jwk.get("kid")


def sign(payload, key, kid=None):
    """Detached JWS over the encrypted text as it is, not base64 encoded again (RFC 7797, "b64": false)."""
    head = b64u(json.dumps({"alg": "RS256", **({"kid": kid} if kid else {}), "b64": False}, separators=(",", ":")).encode())
    sig = key.sign(f"{head}.{payload}".encode(), rsa_padding.PKCS1v15(), hashes.SHA256())
    return f"{head}..{b64u(sig)}"


def verify(payload, jws, key):
    """True only for a valid RS256 signature of exactly this payload."""
    try:
        head, middle, sig = jws.strip().split(".")
        h = json.loads(unb64(head))
        if h.get("alg") != "RS256" or h.get("b64") is not False or middle:  # never let the answer choose "none" or HMAC
            return False
        key.verify(unb64(sig), f"{head}.{payload}".encode(), rsa_padding.PKCS1v15(), hashes.SHA256())
        return True
    except (InvalidSignature, ValueError, AttributeError, binascii.Error):
        return False


# ---------------------------------------------------------------- HTTP client
class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):  # credentials and PANs go to the configured host only
        return None


class Client:
    def __init__(self):
        self.base = base_url()
        host = urllib.parse.urlparse(self.base)
        if host.scheme != "https" and host.hostname not in ("127.0.0.1", "localhost"):
            raise ValueError("XRAY_MFC_BASE_URL needs https")
        self.client_id = _env("XRAY_MFC_CLIENT_ID")
        self.key = aes_key(_env("XRAY_MFC_ENCRYPTION_KEY"))
        self.iv = _env("XRAY_MFC_AES_IV").encode()
        if len(self.iv) != 16:
            raise ValueError("XRAY_MFC_AES_IV must be 16 characters")
        self.url_key = _env("XRAY_MFC_URL_KEY").encode()
        if len(self.url_key) != 32:
            raise ValueError("XRAY_MFC_URL_KEY must be 32 characters")
        self.private, self.kid = load_key(_env("XRAY_MFC_PRIVATE_KEY_FILE"), True)
        self.public, _ = load_key(_env("XRAY_MFC_PUBLIC_KEY_FILE"), False)
        self.timeout = float(_env("XRAY_MFC_TIMEOUT", "90"))
        self.opener = urllib.request.build_opener(_NoRedirect)
        self.lock, self._token, self._until, self._refused = threading.Lock(), None, 0.0, ""

    def _post(self, path, data, headers):
        req = urllib.request.Request(self.base + path, data=data, method="POST", headers={"Accept": "application/json", **headers})
        try:
            with self.opener.open(req, timeout=self.timeout) as r:
                return r.status, r.read(MAX_ANSWER)
        except urllib.error.HTTPError as e:
            with e:
                return e.code, e.read(MAX_ANSWER)
        except OSError as e:  # URLError, timeouts, TLS
            raise MfcError(502, "MF Central is not responding right now. Please try again in a few minutes.", f"{path}: {e!r}") from e

    def token(self, old=None):
        """The cached token; a new one when it is about to expire or is `old` (just refused)."""
        with self.lock:
            if self._token and self._token != old and time.monotonic() < self._until:
                return self._token
            if self._refused:  # asking again with the same wrong login could lock NJ's account
                raise MfcError(502, "MF Central is not available right now. Please try again later.", "login refused before, not tried again until a restart")
            basic = base64.b64encode(f"{self.client_id}:{_env('XRAY_MFC_CLIENT_SECRET')}".encode()).decode()
            form = urllib.parse.urlencode({"grant_type": "password", "username": _env("XRAY_MFC_USERNAME"), "password": _env("XRAY_MFC_PASSWORD")})
            status, raw = self._post("/oauth/token", form.encode(),
                                     {"Authorization": "Basic " + basic, "Content-Type": "application/x-www-form-urlencoded"})
            try:
                j = json.loads(raw)
                token, life = str(j["access_token"]), float(j.get("expires_in") or 300)
            except (ValueError, KeyError, TypeError):
                try:
                    why = scrub(_problem(json.loads(raw)))
                except (ValueError, AttributeError):
                    why = ""
                if status in (400, 401, 403):
                    self._refused = why or str(status)
                raise MfcError(502, "MF Central is not available right now. Please try again later.", f"token: HTTP {status} {why or 'no access_token'}") from None
            self._token, self._until = token, time.monotonic() + max(30.0, life - 60)
            return token

    def call(self, api, payload):
        """One signed and encrypted API call; the decrypted answer."""
        body = encrypt(json.dumps(payload, separators=(",", ":")), self.key, self.iv)
        data = json.dumps({"request": body, "signature": sign(body, self.private, self.kid)}).encode()
        token = self.token()
        for again in (True, False):
            status, raw = self._post("/api/client/V1/" + api, data, {
                "Authorization": "Bearer " + token, "ClientId": self.client_id, "Content-Type": "application/json"})
            if status == 401 and again:
                token = self.token(old=token)
                continue
            return self._open(api, status, raw)

    def _open(self, api, status, raw):
        try:
            j = json.loads(raw)
        except ValueError:
            j = None
        if not isinstance(j, dict):
            raise MfcError(502, "MF Central is not responding right now. Please try again in a few minutes.", f"{api}: HTTP {status}, not JSON")
        signed = "signature" in j
        if not signed and str(j.get("response", "")).startswith("{"):  # access errors come as plain text
            j = _inner(j)
        elif isinstance(j.get("response"), str):
            if not verify(j["response"], j.get("signature"), self.public):
                raise MfcError(502, "MF Central's answer could not be verified, so it was not used.", f"{api}: bad response signature")
            try:
                j = _inner(json.loads(decrypt(j["response"], self.key, self.iv)))
            except ValueError:
                raise MfcError(502, "MF Central's answer could not be read.", f"{api}: cannot decrypt") from None
            if not isinstance(j, dict):
                j = {"data": j}
        if not signed and status < 400 and not _problem(j):  # holdings are only ever taken from a signed answer
            raise MfcError(502, "MF Central's answer could not be verified, so it was not used.", f"{api}: HTTP {status}, unsigned answer")
        problem = _problem(j)
        if status in (401, 403, 429) or status >= 500:  # our access, not something the investor typed
            raise MfcError(502, "MF Central is not available right now. Please try again later.", f"{api}: HTTP {status} {scrub(problem)}")
        if status >= 400 or problem:  # refused: the caller knows what it means for the investor
            raise MfcError(422, "", f"{api}: HTTP {status} {scrub(problem)}", problem)
        return j


def _inner(j):
    """Some answers hold the real one once more, as JSON text in "response"."""
    try:
        return json.loads(j["response"]) if isinstance(j, dict) and isinstance(j.get("response"), str) else j
    except ValueError:
        return j


def _problem(j):
    """The error text of an answer, or ''."""
    e = j.get("errors") or j.get("error")
    if not e:
        return ""
    e = e[0] if isinstance(e, list) else e
    if isinstance(e, dict):
        return " ".join(str(e.get(k)) for k in ("code", "message", "errorCode", "errorMessage") if e.get(k)) or "error"
    return " ".join(filter(None, [str(e), str(j.get("error_description") or j.get("message") or "")]))


_client, _client_lock = None, threading.Lock()


def client():
    global _client
    with _client_lock:
        if _client is None:
            _client = Client()
        return _client


# ---------------------------------------------------------------- holdings
def _num(v):
    try:
        return float(str(v).replace(",", ""))
    except (TypeError, ValueError):
        return 0.0


def _day(v):
    s = str(v or "").strip()
    for cut, fmt in ((11, "%d-%b-%Y"), (10, "%Y-%m-%d"), (10, "%d-%m-%Y"), (10, "%d/%m/%Y")):
        try:
            return datetime.strptime(s[:cut], fmt).date()
        except ValueError:
            pass
    return None


def _rows(j, name):
    """Every row of every list called `name` (any letter case), wherever it sits."""
    out = []
    if isinstance(j, list):
        for x in j:
            out += _rows(x, name)
    elif isinstance(j, dict):
        for k, v in j.items():
            if k.lower() == name and isinstance(v, list):
                out += [{str(a).lower(): b for a, b in r.items()} for r in v if isinstance(r, dict)]
            else:
                out += _rows(v, name)
    return out


def holdings(doc, today=None):
    """The scan's input from a CAS detail document: one holding per scheme (folios
    added up), dated from its first transaction, plus the SIPs of the last month."""
    today = today or date.today()
    first, sip = {}, 0.0
    key = lambda r: (str(r.get("folio") or ""), str(r.get("scheme") or ""), str(r.get("isin") or "").upper())  # noqa: E731
    for r in _rows(doc, "dttransaction"):
        d = _day(r.get("trxndate") or r.get("posteddate"))
        if d is None or _num(r.get("trxnunits")) <= 0:
            continue
        first[key(r)] = min(d, first.get(key(r), d))
        what = str(r.get("trxndesc") or "").lower()
        if 0 <= (today - d).days <= 31 and re.search(r"\bsip\b|systematic (investment|purchase)", what) and "reject" not in what:
            sip += max(0.0, _num(r.get("trxnamount")))
    out, as_of = {}, None
    for r in _rows(doc, "dtsummary"):
        units = _num(r.get("closingbalance"))
        value = _num(r.get("marketvalue")) or units * _num(r.get("nav"))
        name = re.sub(r"\s+", " ", str(r.get("schemename") or "")).strip()
        if value <= 0 or not name:
            continue  # a folio that was sold completely
        cost = _num(r.get("costvalue"))
        isin = str(r.get("isin") or "").strip().upper()
        nav_day, bought = _day(r.get("lastnavdate")), first.get(key(r))
        as_of = max(filter(None, (as_of, nav_day)), default=None)
        h = out.setdefault((isin or name, str(r.get("brokercode") or "").strip().upper()),
                           {"kind": "mf", "raw": name, "isin": isin, "advisor": str(r.get("brokercode") or "").strip(),
                            "invested": 0.0, "value": 0.0, "costKnown": True, "_first": None})
        h["invested"] += cost or value
        h["value"] += value
        h["costKnown"] = h["costKnown"] and cost > 0
        h["_first"] = min(filter(None, (h["_first"], bought)), default=None)
    rows = []
    for h in out.values():
        d = h.pop("_first")
        rows.append({**h, "invested": round(h["invested"], 2), "value": round(h["value"], 2),
                     "years": max(0.1, round(((as_of or today) - d).days / 365.25, 1)) if d else 3})
    return {"holdings": rows, "asOf": as_of.isoformat() if as_of else None, "sip": round(sip)}


# ---------------------------------------------------------------- the investor's request
_pending, _asked, _lock = {}, {}, threading.Lock()
NO_MATCH = "MF Central did not find this PAN and mobile number together. Use the mobile number registered with your mutual funds."
WRONG_QR = "MF Central did not accept this QR code. Upload the file you got on its page for this request."
STILL = "MF Central is still preparing your holdings. Please try again in a few minutes."


def _allow(*keys):
    t = time.monotonic()
    with _lock:
        for k in [k for k, v in _asked.items() if v[-1] < t - 3600]:
            del _asked[k]
        recent = {k: [x for x in _asked.get(k, []) if x > t - 3600] for k in keys}
        if any(len(v) >= PER_HOUR for v in recent.values()):
            raise MfcError(429, "Too many requests. Try again in an hour")
        for k, v in recent.items():
            _asked[k] = v + [t]


def return_url(origin, sid):
    """Where MF Central sends the investor back: our own page, which then asks for the QR
    code. XRAY_MFC_RETURN_URL is the site's public address; without it, the address the
    visitor's browser uses now."""
    base = _env("XRAY_MFC_RETURN_URL") or str(origin or "")
    u = urllib.parse.urlparse(base)
    if u.scheme not in ("http", "https") or not u.hostname:
        raise MfcError(502, "MF Central is not available right now. Please try again later.", "no return address: set XRAY_MFC_RETURN_URL")
    return f"{u.scheme}://{u.netloc}{u.path.rstrip('/')}/?mfc={sid}"


def start(pan, mobile, consent, origin, send=None):
    """Open a request at MF Central; the answer has the address of its page for the investor."""
    pan = re.sub(r"\s", "", str(pan or "")).upper()
    mobile = re.sub(r"^(91|0)(?=\d{10}$)", "", re.sub(r"\D", "", str(mobile or "")))
    if not PAN.fullmatch(pan):
        raise MfcError(400, "Enter a valid PAN, like ABCDE1234F")
    if not re.fullmatch(r"[6-9]\d{9}", mobile):
        raise MfcError(400, "Enter a valid 10-digit mobile number")
    if consent is not True:
        raise MfcError(400, "Your consent is needed first")
    sid = secrets.token_urlsafe(24)
    who = {"clientRefNo": str(uuid.uuid4()), "pan": pan, "pekrn": "", "reqId": "", "mobile": mobile, "email": "",
           "redirectUrl": return_url(origin, sid)}
    _allow("m" + mobile, "p" + hashlib.sha256(pan.encode()).hexdigest())
    try:
        r = (send or client().call)("newCasRequest", {
            **who, "fromDate": _env("XRAY_MFC_FROM_DATE", "01-Apr-1980"), "toDate": _mfc_day(date.today())})
    except MfcError as e:
        raise MfcError(e.status, e.message or NO_MATCH, e.detail) from e
    if not r.get("reqId"):
        raise MfcError(502, "MF Central is not available right now. Please try again later.", "newCasRequest: no reqId, fields " + ", ".join(sorted(r)))
    t = time.monotonic()
    with _lock:
        for k in [k for k, v in _pending.items() if v["until"] < t and not v["busy"]]:
            del _pending[k]
        _pending[sid] = {"until": t + SESSION_TTL, "tries": 0, "busy": False,
                         "ids": {"clientRefNo": who["clientRefNo"], "reqId": r["reqId"]}}
    url = page_url({**who, "reqId": r["reqId"], "otpRef": r.get("otpRef")}, client().url_key, page_base())
    return {"id": sid, "url": url, "expiresInSeconds": SESSION_TTL}


def _mfc_day(d):
    """02-Jan-2027, whatever language the server runs in."""
    return f"{d.day:02d}-{'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split()[d.month - 1]}-{d.year}"


def _qr(text):
    """The uploaded QR file, in the base64 MF Central wants. It is passed on unread, as NJ does."""
    try:
        raw = unb64(str(text or "").rpartition(",")[2])  # a data: address is fine too
    except ValueError:
        raw = b""
    if len(raw) > MAX_QR:
        raise MfcError(400, "This file is too large. Upload the QR code you got from MF Central.")
    if not raw.startswith(QR_FILES):
        raise MfcError(400, "Upload the QR code as an image or PDF.")
    return base64.b64encode(raw).decode()


def finish(sid, qr, send=None, wait=5.0):
    """Hand the QR code to MF Central and read the holdings it answers with."""
    send = send or client().call
    with _lock:
        s = _pending.get(str(sid or ""))
        if s is None or s["until"] < time.monotonic():
            _pending.pop(str(sid or ""), None)
            raise MfcError(410, "This MF Central request has expired. Start again.")
        if s["busy"]:
            raise MfcError(409, "Your funds are already being fetched")
        s["busy"] = True
    try:
        qr = _qr(qr)
        if s["tries"] >= MAX_TRIES:
            with _lock:
                _pending.pop(sid, None)
            raise MfcError(429, "Too many attempts. Start a new request.")
        for turn in range(6):  # the holdings can take a moment to be ready
            try:
                doc = send("validateQRCode", {**s["ids"], "qrCode": qr})
                break
            except MfcError as e:
                if "process of generating" not in e.problem.lower():
                    if e.status == 422:
                        s["tries"] += 1
                    raise MfcError(e.status, e.message or WRONG_QR, e.detail) from e
                if turn == 5:
                    raise MfcError(503, STILL, e.detail) from e
            time.sleep(wait)
        out = holdings(doc)
        if not out["holdings"]:
            if not _rows(doc, "dtsummary"):  # e.g. a "summary" answer, whose layout nobody has shown us yet
                raise MfcError(502, "MF Central's answer could not be read.", "validateQRCode: no dtSummary, fields " + _fields(doc))
            raise MfcError(404, "MF Central has no current mutual fund holdings for this PAN and mobile number.", "validateQRCode: no current holdings")
        with _lock:
            _pending.pop(sid, None)
        return out
    finally:
        s["busy"] = False


def _fields(j, depth=0):
    """Field names only, never values, for the log."""
    if isinstance(j, list):
        return f"[{_fields(j[0], depth)}]" if j else "[]"
    if isinstance(j, dict) and depth < 4:
        return "{" + ", ".join(f"{k}{_fields(v, depth + 1)}" for k, v in sorted(j.items())) + "}"
    return ""


# ---------------------------------------------------------------- command line
def _shape(j, depth=0):
    """Field names and types only, so the output can be shared."""
    pad = "  " * depth
    if isinstance(j, dict):
        for k, v in j.items():
            print(f"{pad}{k}: {type(v).__name__}")
            _shape(v, depth + 1)
    elif isinstance(j, list) and j:
        _shape(j[0], depth)


def check_site():
    """The AI server and web search, as the site uses them. Sends one fixed question to each."""
    import websearch  # reads the settings that are open now
    base, model = os.environ.get("XRAY_LLM_BASE_URL", "").rstrip("/"), os.environ.get("XRAY_LLM_MODEL", "")
    if _unset("XRAY_LLM_BASE_URL"):
        print("--  AI server: not set up")
    else:
        import aiserver
        print("\n".join(aiserver.report(aiserver.connect(base, os.environ.get("XRAY_LLM_API_KEY", ""), model))))
    if not websearch.configured():
        return print("--  web search: not set up")
    r = websearch.search("RBI repo rate India")
    print("ok  web search answers" if r["ok"] else "FAILED  " + r["error"])


def main(argv):
    from getpass import getpass
    f = ROOT / ".env"
    if f.exists():
        for line in f.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.strip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    load_settings()
    if argv[:1] == ["lock"]:
        found = lock_keys_folder()
        password = getpass("Password (long and random, the file may be public; the present one keeps the other values): ") if found else ""
        old = unlock(LOCK.read_text(encoding="utf-8"), password) if password.strip() and LOCK.is_file() else None
        if (old is None and len(password.strip()) < 20) or password != getpass("Again: "):
            return print("Nothing locked: needs keys/uat.env or keys/site.env, and the same password twice: the present one, or a new one of 20 characters or more") or 1
        found = {**(old or {}), **found}
        LOCK.write_text(lock(found, password), encoding="utf-8")
        return print(f"ok  {LOCK.name} holds {', '.join(found)}; now delete the keys folder") or 0
    if argv[:1] not in (["check"], ["try"]):
        return print("Usage: python3 shared/server/mfcentral.py check | try | lock") or 2
    open_lock()
    if argv[0] == "check":
        check_site()
    if missing():
        return print("Missing: " + ", ".join(missing())) or 1
    try:
        c = client()
        print(f"ok  settings and keys load ({c.base})")
        text = encrypt('{"a":1}', c.key, c.iv)
        assert decrypt(text, c.key, c.iv) == '{"a":1}'
        same = verify(text, sign(text, c.private, c.kid), c.public)
        print("ok  encryption and signing work" + ("" if same else " (the public key belongs to another pair, as when MF Central signs with its own)"))
        c.token()
        print("ok  MF Central accepted the client id and password")
        if argv[0] == "check":
            return 0

        def shown(api, payload):
            r = c.call(api, payload)
            print(f"ok  {api} answered with:")
            _shape(r, 2)
            return r
        s = start(getpass("PAN (hidden): "), input("Mobile registered with the funds: "), True, "http://localhost:8080", shown)
        print("\nOpen this address in your browser, approve, and save the QR code:\n\n" + s["url"] + "\n")
        qr = Path(input("The QR code file (type its path): ").strip().strip("'\"")).expanduser().read_bytes()
        out = finish(s["id"], base64.b64encode(qr).decode(), shown)
        print(f"ok  {len(out['holdings'])} holdings read")
        return 0
    except MfcError as e:
        if e.detail.startswith("token: HTTP 4"):
            return print(f"FAILED  MF Central refused NJ's login [{e.detail}]. Don't repeat this: put the right XRAY_MFC_CLIENT_SECRET, "
                         "XRAY_MFC_USERNAME and XRAY_MFC_PASSWORD in .env first") or 1
        return print(f"FAILED  {e.message} [{e.detail}]") or 1
    except (OSError, ValueError, KeyError) as e:
        return print(f"FAILED  settings: {type(e).__name__}: {e}") or 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
