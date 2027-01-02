"""What the web server lets out, and how much it lets in (used by server.py).

- public_file(): only the site's own files are served (an allowlist, checked on
  the decoded and resolved path). Everything else in web/, such as .env, the
  scans database, leads.jsonl and the Python source, is a 404 however the URL
  is written (%2e, /./, /js/../, ...). No folder listings.
- packed(): gzip copies of text files, kept in memory.
- security_headers(): CSP and friends on every response.
- RateLimit: a sliding window per visitor, for OTP, leads and AI calls.

Standard library only.
"""
import base64
import gzip
import hashlib
import os
import re
import threading
import time
import urllib.parse
from pathlib import Path

SHARED = Path(__file__).resolve().parent.parent
ROOT = SHARED.parent

PUBLIC_DIRS = {"assets", "css", "js", "vendor", "samples", "screenshots"}
PUBLIC_FILES = {"robots.txt", "manifest.webmanifest", "favicon.ico"}
PUBLIC_TYPES = {
    ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml",
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon",
    ".pdf": "application/pdf", ".zip": "application/zip", ".txt": "text/plain; charset=utf-8",
    ".webmanifest": "application/manifest+json", ".woff2": "font/woff2",
}
GZIP_TYPES = {".css", ".js", ".svg", ".txt", ".webmanifest"}


def public_file(raw_path, hide=(), folders=(ROOT / "general", SHARED)):
    """The file behind a URL path, or None when it is not part of the public site.
    Looked for in the app's own folder first, then in shared/."""
    path = urllib.parse.unquote(raw_path.split("?", 1)[0].split("#", 1)[0])
    if "\\" in path or "\0" in path:
        return None
    parts = path.split("/")[1:]
    if not parts or any(p in ("", ".", "..") or p.startswith((".", "_")) for p in parts):
        return None
    if parts[0] in hide:
        return None
    if len(parts) == 1:
        if parts[0] not in PUBLIC_FILES:
            return None
    elif parts[0] not in PUBLIC_DIRS:
        return None
    if Path(parts[-1]).suffix.lower() not in PUBLIC_TYPES:
        return None
    for folder in folders:
        try:
            f = folder.joinpath(*parts).resolve()
            f.relative_to(folder)  # a link must not lead out of the site
            if f.is_file():
                return f
        except (OSError, ValueError):
            pass
    return None


_packed, _packed_lock = {}, threading.Lock()


def etag(raw):
    return '"' + hashlib.sha256(raw).hexdigest()[:20] + '"'


def packed(f):
    """(bytes, gzip bytes or None, etag) of a public file, re-read when it changes on disk."""
    st = f.stat()
    stamp = (st.st_mtime_ns, st.st_size)
    with _packed_lock:
        hit = _packed.get(f)
        if hit and hit[0] == stamp:
            return hit[1]
    raw = f.read_bytes()
    out = (raw, gzip.compress(raw, 6) if f.suffix.lower() in GZIP_TYPES and len(raw) > 1024 else None, etag(raw))
    with _packed_lock:
        _packed[f] = (stamp, out)
    return out


# ---------------------------------------------------------------- headers
def inline_hashes(html):
    """CSP hashes of the page's own inline scripts, so no other inline script can run."""
    found = re.findall(r"<script>(.*?)</script>", html, flags=re.S)
    return [f"'sha256-{base64.b64encode(hashlib.sha256(s.encode()).digest()).decode()}'" for s in found]


def security_headers(html=None, backend="", https=False):
    """Headers for every response; with html, also that page's Content-Security-Policy."""
    out = {"X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin",
           "Permissions-Policy": "camera=(), geolocation=(), payment=(), microphone=(self)"}
    if https:
        out["Strict-Transport-Security"] = "max-age=31536000"
    # Which sites may show WealthGenix in a frame. 'self' = none but this one.
    frames = os.environ.get("XRAY_FRAME_ANCESTORS", "").strip() or "'self'"
    if frames == "'self'":
        out["X-Frame-Options"] = "SAMEORIGIN"
    if html is not None:
        connect = " ".join(filter(None, ["'self'", backend]))
        out["Content-Security-Policy"] = "; ".join([
            "default-src 'self'", "script-src 'self' " + " ".join(inline_hashes(html)),
            "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
            "img-src 'self' data: blob:", "media-src 'self' data: blob:", "worker-src 'self' blob:", "connect-src " + connect,
            "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors " + frames])
    return out


# ---------------------------------------------------------------- limits
class RateLimit:
    """At most `count` calls per `window` seconds for each key."""

    def __init__(self, count, window):
        self.count, self.window = count, window
        self.calls, self.lock = {}, threading.Lock()

    def allow(self, key):
        if self.count <= 0:
            return True  # 0 = no limit
        t = time.monotonic()
        with self.lock:
            if len(self.calls) > 5000:  # drop visitors who have been quiet for a whole window
                self.calls = {k: v for k, v in self.calls.items() if v and v[-1] > t - self.window}
            recent = [x for x in self.calls.get(key, ()) if x > t - self.window]
            ok = len(recent) < self.count
            if ok:
                recent.append(t)
            self.calls[key] = recent
            return ok


# ---------------------------------------------------------------- leads
LEAD_TEXT = {"source": 20, "investor": 80, "slot": 60, "partner": 80, "slot_date": 10, "goal": 80, "risk": 20, "status": 20}
LEAD_NUMBERS = ("goal_cost_then", "years", "sip_needed", "sip_capacity", "progress", "score", "portfolio", "njShare")
LEAD_LISTS = ("mix", "top_actions", "opportunity")


def clean_lead(body):
    """A call booking with only the fields the site sends, or None without a name and a valid mobile."""
    text = lambda v, n: re.sub(r"\s+", " ", str(v if v is not None else "")).strip()[:n]  # noqa: E731
    phone = re.sub(r"\D", "", str(body.get("phone") or ""))
    phone = re.sub(r"^(91|0)(?=\d{10}$)", "", phone)
    if not re.fullmatch(r"[6-9]\d{9}", phone) or not text(body.get("investor"), 80):
        return None
    out = {k: text(body[k], n) for k, n in LEAD_TEXT.items() if body.get(k) is not None}
    out["phone"] = phone
    for k in LEAD_NUMBERS:
        v = body.get(k)
        if isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) < 1e15:
            out[k] = v
    for k in LEAD_LISTS:
        if isinstance(body.get(k), list):
            out[k] = [text(v, 200) for v in body[k][:10]]
    return out
