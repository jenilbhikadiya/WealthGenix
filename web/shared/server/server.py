#!/usr/bin/env python3
"""NJ WealthGenix: the web server every app runs on. It serves one app's pages,
its data APIs and the AI proxy for a self-hosted model.

Start an app with the start.py in its folder, from web/:

    cp .env.example .env         # fill in your model's URL, key and name
    python3 general/start.py     # any investor    http://localhost:8080
    python3 client/start.py      # NJ client       http://localhost:8081
    python3 partner/start.py     # NJ partner      http://localhost:8082
    python3 start.py             # all three together

APPS below says which role and which APIs each one has; the others answer 404.
A page or script is looked for in the app's own folder first, then in shared/.

Two flavors of every app (XRAY_FLAVOR in .env, or --flavor):
    --flavor nj     # NJ presentation (default): everything
    --flavor user   # real users: investor product only

The model must expose an OpenAI-compatible /chat/completions endpoint
(vLLM, Ollama, LM Studio, TGI, DashScope compatible mode, ...).
The agent file is sent as the system prompt on every call.
"""
import argparse
import functools
import gzip
import ipaddress
import json
import os
import queue
import re
import select
import socket
import sys
import threading
import time
import urllib.error
import urllib.parse
from datetime import date
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SHARED = Path(__file__).resolve().parent.parent
ROOT = SHARED.parent  # web/: the app folders, .env, mfc.lock, data/
sys.path[:0] = [str(SHARED / "server"), str(ROOT / "general")]  # general/ has accounts.py (login, saved scans)

# role: whose NJ data (njdata.py) the app shows; None = no NJ data.
# apis: the paths it answers, next to COMMON_APIS. port: counted from PORT (8080).
COMMON_APIS = ("/api/health", "/api/voice", "/api/chat", "/api/chatlog", "/api/funds", "/api/market", "/api/growth")
APPS = {
    "general": {"title": "General (any investor)", "role": None, "port": 0,
                "apis": ("/api/v1", "/api/mfc", "/api/xray", "/api/doccheck", "/api/lead")},
    "client": {"title": "Client (NJ E-Wealth)", "role": "ewealth", "port": 1,
               "apis": ("/api/nj", "/api/xray", "/api/doccheck", "/api/lead")},
    "partner": {"title": "Partner (NJ Partner Desk)", "role": "partner", "port": 2, "apis": ("/api/nj",)},
}


def load_env(path: Path) -> None:
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


# .env first: the modules below read their settings (voice servers, web search,
# chat log, market data) from the environment when they are imported.
_own_port = os.environ.get("PORT")  # set for this process, not in the .env all apps share
load_env(ROOT / ".env")

import accounts  # noqa: E402
import chatstore  # noqa: E402
import mfcentral  # noqa: E402
mfcentral.load_settings()
if os.environ.pop("XRAY_STARTING", "") and not {"-h", "--help"} & set(sys.argv):  # set by start.py, not when a test imports this
    mfcentral.open_lock()  # asks for the password; also before the modules below read their settings
import agentprompt  # noqa: E402
import aiserver  # noqa: E402
import answertext  # noqa: E402
import chatlog  # noqa: E402
import ctxbudget  # noqa: E402
import marketdata  # noqa: E402
import markettools  # noqa: E402
import njdata  # noqa: E402
import voice  # noqa: E402
import webguard  # noqa: E402
import websearch  # noqa: E402

BASE_URL = os.environ.get("XRAY_LLM_BASE_URL", "").rstrip("/")
API_KEY = os.environ.get("XRAY_LLM_API_KEY", "")
MODEL = os.environ.get("XRAY_LLM_MODEL", "").strip() or "qwen"  # auto = the first chat model that answers
# What visitors see ("Powered by NJ AI"): never the raw model id from the endpoint.
LABEL = os.environ.get("XRAY_LLM_LABEL", "").strip() or "NJ AI"
# The model server's own error text can name the model or its address ("The model `x` does
# not exist"), so the browser only ever gets this. The details are in the terminal log.
AI_DOWN = {"error": "The AI server is not responding right now."}
# For the developer's terminal only (chat logs): which model answered.
def model_desc():
    return f"model {MODEL} @ {urllib.parse.urlparse(BASE_URL).netloc or BASE_URL}" if BASE_URL else "no model"


MODEL_DESC = model_desc()
AGENT_FILE = ROOT / (os.environ.get("XRAY_AGENT_FILE") or "shared/agent/agent.md")
if not AGENT_FILE.exists() and (SHARED / os.environ.get("XRAY_AGENT_FILE", "")).is_file():
    AGENT_FILE = SHARED / os.environ["XRAY_AGENT_FILE"]  # "agent/agent.md" in a .env from before the split
TIMEOUT = float(os.environ.get("XRAY_LLM_TIMEOUT", "60"))  # seconds of silence from the model before giving up
TEMPERATURE = float(os.environ.get("XRAY_LLM_TEMPERATURE", "0.4"))
# Qwen3 "thinks" before it answers by default. The thinking is hidden from the
# visitor but eats the answer's token budget, so a short chat reply could come
# back empty or cut off. Off by default (sent as chat_template_kwargs, which
# vLLM and SGLang pass to the Qwen3 template; other servers ignore it, and one
# that rejects it is retried without it). XRAY_LLM_THINKING=1 turns it back on
# for every answer, 0 keeps it off for every answer.
# Default "auto": thinking only for questions with several parts or format asks
# ("how many clients and their scores in a table"), where planning the answer
# first pays off; simple questions stay fast. Those answers get
# XRAY_LLM_THINK_TOKENS more tokens so the thinking can't eat the answer.
THINKING_MODE = os.environ.get("XRAY_LLM_THINKING", "auto").strip().lower()
THINKING = THINKING_MODE in ("1", "on", "true", "always")
THINK_EXTRA = int(os.environ.get("XRAY_LLM_THINK_TOKENS", "1500"))
_extras_ok = True  # False once the endpoint has rejected chat_template_kwargs
PORT = int(os.environ.get("PORT") or "8080")
LEADS_FILE = ROOT / os.environ.get("XRAY_LEADS_FILE", "leads.jsonl")
FLAVORS = ("nj", "user")
FLAVOR = os.environ.get("XRAY_FLAVOR", "nj").strip().lower()


def share_tags(html: str, host: str, https: bool) -> str:
    """The picture a shared link shows in WhatsApp and elsewhere. It needs the full
    address, which only the running server knows."""
    if not re.fullmatch(r"[A-Za-z0-9.-]{1,253}(:\d{1,5})?", host or ""):
        return html
    base = f"{'https' if https else 'http'}://{host}"
    return html.replace("</title>", f"""</title>
  <meta property="og:url" content="{base}/" />
  <meta property="og:image" content="{base}/assets/brand/share.png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta name="twitter:card" content="summary_large_image" />""", 1)


def page_html(app: str) -> str:
    """The app's index.html with the shared pieces (shared/html) it includes."""
    return re.sub(r"[ \t]*<!-- include ([\w-]+) -->\n?", lambda m: (SHARED / "html" / f"{m[1]}.html").read_text(encoding="utf-8"),
                  (ROOT / app / "index.html").read_text(encoding="utf-8"))


def flavor_html(html: str, flavor: str, mfc: bool | None = None) -> str:
    """Keep only the markup for this flavor. NJ-only blocks are wrapped in
    <!-- nj-only --> ... <!-- /nj-only -->, real-user blocks in user-only.
    The same for MF Central: mfc-only blocks when it is set up on this server,
    no-mfc blocks when it is not (None = leave both)."""
    if mfc is not None:
        gone = "no-mfc" if mfc else "mfc-only"
        html = re.sub(rf"[ \t]*<!-- {gone} -->.*?<!-- /{gone} -->\n?", "", html, flags=re.S)
    drop = "user-only" if flavor == "nj" else "nj-only"
    html = re.sub(rf"[ \t]*<!-- {drop} -->.*?<!-- /{drop} -->\n?", "", html, flags=re.S)
    html = re.sub(r"<html\b", f'<html data-flavor="{flavor}"', html, count=1)
    return html


def flavor_js(flavor: str, backend: str | None = None) -> str:
    """The flavor, plus an optional separate backend URL for login and saved
    scans (XRAY_BACKEND_URL; empty = this server, see general/accounts.py and general/js/account.js)."""
    backend = (os.environ.get("XRAY_BACKEND_URL", "") if backend is None else backend).strip().rstrip("/")
    js = (f'window.XRAY_FLAVOR = "{flavor}";\n'
          'document.documentElement.setAttribute("data-flavor", window.XRAY_FLAVOR);\n')
    if backend:
        js += f"window.XRAY_BACKEND = {json.dumps(backend)};\n"
    elif not accounts.login_available():
        js += "window.XRAY_LOGIN = false;\n"  # no way to send an OTP: scans work, nothing is saved
    return js


# Limits per visitor (0 = off). Bodies: a scan with its report is well under 6 MB.
MAX_BODY = 6 * 1024 * 1024
LIMITS = {
    "otp": webguard.RateLimit(int(os.environ.get("XRAY_RATE_OTP", "20")), 600),    # OTP requests + checks, per 10 minutes
    "lead": webguard.RateLimit(int(os.environ.get("XRAY_RATE_LEAD", "20")), 3600),  # call bookings, per hour
    "ai": webguard.RateLimit(int(os.environ.get("XRAY_RATE_AI", "60")), 60),        # model and voice calls, per minute
}
_leads_lock = threading.Lock()

# Appended after the user's agent file so the output always parses and the
# compliance basics hold, whatever the agent file says.
GUARDRAILS = """
---
## Output contract (added by the scan server)
- About the investor's own portfolio, use ONLY numbers present in the analysis JSON. Do not invent figures, funds or holdings.
- analysis.rules lists the rulebook rules that fired. Explain them; never add, drop or recompute a rule or its numbers.
- In chat, follow the "(Question type: ...)" tag on the latest message: GENERAL = no portfolio talk at all;
  PORTFOLIO = general principle first, then the investor's own numbers.
- General questions about Indian mutual funds (categories, how SIPs work, well-known schemes and fund houses) may be
  answered from your general knowledge of the Indian market. Quote a scheme's return only from the live AMFI market
  data below; otherwise say the investor can ask "top funds by 1-year return" for live figures. Never say you only
  know a handful of schemes.
- Rankings and "best/top funds" lists come ONLY from the live AMFI market data below. If there is none, say live market
  data isn't available right now; never rank the funds in the investor's report or any demo/sample scheme as if they
  were the market.
- The AMFI market data ranks schemes by RETURN only. It has no AUM (fund size). For "largest / biggest funds" or
  "by AUM" questions, use AUM figures from the LIVE WEB RESULTS with their source and date; if there are none, say
  live AUM data isn't available here and where to check it (AMFI's monthly data, each fund's factsheet). Never give an
  AUM figure from memory and never present a return ranking as a size ranking.
- Never push NJ Mutual Fund's own schemes. NJ is the platform, not the product: suggest any scheme from any fund house
  that the real data supports, and tell the investor to contact an NJ partner for free to invest in it (or any scheme)
  and check which one fits. Never tell them to open, download or buy in the NJ E-Wealth app. Do not tag schemes "(NJ)" or add NJ schemes to a list they did not earn a place in.
- Never guarantee returns. You provide insights, not investment advice.
- Cite only sources listed in analysis.data.sources, with their as-of date, or the LIVE WEB RESULTS the server adds.
  You cannot browse the web yourself; without LIVE WEB RESULTS you have no live data on IPOs, stocks, prices or news.
- If analysis.data.mode is "illustrative", say the figures are illustrative.
"""

XRAY_FORMAT = """Return ONLY a JSON object, no markdown fences, with exactly these keys:
{
  "headline": "one sentence, max 18 words, addresses the investor by first name and states the score",
  "summary": "2 sentences on the overall picture",
  "insights": {"cost": "...", "overlap": "...", "performance": "...", "allocation": "...", "goal": "...", "fixedIncome": "only if that check is present", "concentration": "only if that check is present", "tax": "only if that check is present"},
  "actions": [{"title": "max 7 words", "why": "one sentence"}, {"title": "...", "why": "..."}, {"title": "...", "why": "..."}],
  "nj_message": "1-2 sentences on getting this fixed with NJ, ending with \"Contact an NJ partner for free and grow your portfolio.\" (investing then happens through the partner and their app); never name or promote an NJ Mutual Fund scheme",
  "partner_pitch": "one sentence inviting a call with the NJ partner",
  "data_note": "one short sentence on data freshness and source, e.g. 'Returns from AMFI NAVs as of 2 Dec 2026.'"
}
Each insight is 1-2 plain-language sentences explaining that check's numbers. Base each insight on the first item in
analysis.rules.issues whose "check" matches that key (keep its numbers and names exactly); if none matches, use the
check's fact. Lead the headline and summary with the first high-severity issues. Never mention rule ids.
If analysis.family is present, it is a household scan: speak to the family, and mention the member scores where useful."""

DOC_FORMAT = """An investor uploaded documents to the scan that cannot be used. For each one you get the file name,
the document type the browser detected, and which required fields it found or is missing. You never see the contents.
Field keys: holder = investor name and PAN; holdings = names of funds, shares, bonds or gold held; ids = folio numbers or ISINs;
units = units or quantity held; value = current market value or NAV; date = statement date; cost = purchase cost (optional).
Document types: bank-statement, salary-slip, form16-itr, invoice, insurance, identity, credit-card, loan, contract-note
(trades, not holdings), capital-gains (sales, not holdings), scanned (image-only PDF, no text), statement-unread
(looks like a holdings statement but its layout could not be read), unknown.
The documents the scan accepts: a CAMS or KFintech Consolidated Account Statement (CAS, detailed, PDF) for mutual funds,
and an NSDL or CDSL CAS for shares, ETFs, bonds and gold bonds held in demat. Several PDFs can be sent together in one .zip.
Return ONLY a JSON object, no markdown fences, with exactly these keys:
{
  "message": "2-3 friendly sentences: name each file, say what it looks like and why it cannot be used, and what is missing",
  "needs": ["each piece of data the document must show, short phrases"],
  "upload": ["2-3 short lines: which document to upload instead and where to get it (camsonline.com, kfintech.com, nsdl.co.in, cdslindia.com)"]
}
Do not ask for or mention any number from the documents. Do not give investment advice."""

LANGS = {"hi": "Hindi (हिन्दी, Devanagari script)", "gu": "Gujarati (ગુજરાતી, Gujarati script)"}
# Other languages a visitor may SPEAK (voice auto-detect, voice.py): the chat answers
# in that language, though the site itself is only in English, Hindi and Gujarati.
SPOKEN = {"mr": "Marathi (मराठी, Devanagari script)", "ta": "Tamil (தமிழ்)", "te": "Telugu (తెలుగు)",
          "kn": "Kannada (ಕನ್ನಡ)", "ml": "Malayalam (മലയാളം)", "bn": "Bengali (বাংলা)", "pa": "Punjabi (ਪੰਜਾਬੀ, Gurmukhi script)",
          "or": "Odia (ଓଡ଼ିଆ)", "as": "Assamese (অসমীয়া)", "ur": "Urdu (اردو)", "ne": "Nepali (नेपाली)",
          "sd": "Sindhi", "ar": "Arabic", "es": "Spanish", "fr": "French", "de": "German", "zh": "Chinese",
          "ja": "Japanese", "ru": "Russian", "pt": "Portuguese", "it": "Italian", "ko": "Korean"}


def question_lang(lang: str, question: str) -> str:
    """The language to answer a chat question in: the site's language, or the
    question's own script when the site is in English (a Hindi question on the
    English site got an English answer in the 2026-12-20 retest)."""
    if lang in LANGS or lang in SPOKEN or not question:
        return lang
    q = str(question)
    if len(re.findall(r"[\u0A80-\u0AFF]", q)) >= 3:
        return "gu" if "gu" in LANGS else lang
    if len(re.findall(r"[\u0900-\u097F]", q)) >= 3:
        return "hi" if "hi" in LANGS else lang
    return lang


def lang_note(lang: str, chat: bool = False) -> str:
    name = LANGS.get(lang) or (SPOKEN.get(lang) if chat else None)
    if not name:
        return ""
    keep = ("Keep fund, scheme, company and people's names, NJ, WealthGenix, NJ E-Wealth, SIP, FD, IPO, ELSS, "
            "Nifty 50, and every number and ₹ amount exactly as in the data.")
    if chat:
        return f"\nAlways answer in {name}, even if the question is in English. {keep}"
    return (f"\n\nLANGUAGE: write every string value in {name}. {keep} "
            "Also add a \"facts\" object with the same keys as \"insights\", each a one-line plain statement of that check's main number, "
            "and a \"reasons\" array with one short sentence starting with the local word for 'Why:' for each item of "
            "analysis.njSuggestions, in the same order. JSON keys stay in English.")


def agent_prompt() -> str:
    """The whole agent file, for the report and the document check."""
    try:
        text = agentprompt.full_text(AGENT_FILE)
    except FileNotFoundError:
        text = "You are WealthGenix, an AI portfolio analyst for NJ Wealth."
    return text + GUARDRAILS + today_note()


def today_note() -> str:
    return f"\nToday's date: {date.today().isoformat()}.\n"


def chat_core() -> str:
    """The start of every chat prompt: the agent file's core blocks and the
    guardrails. It is the same text on every message (no date, no data), so a
    model server with prefix caching (vLLM) reads it once and reuses it."""
    try:
        text = agentprompt.core(AGENT_FILE)
    except FileNotFoundError:
        text = "You are WealthGenix, an AI portfolio analyst for NJ Wealth.\n"
    return text + GUARDRAILS


def chat_extras(active: set) -> str:
    """The agent file's blocks for this question's topics (see agentprompt.py)."""
    try:
        text = agentprompt.extras(AGENT_FILE, active)
    except FileNotFoundError:
        return ""
    return ("\n## Guidance for this question\n\n" + text + "\n") if text else ""


def market_context(question=None) -> str:
    """Live AMFI top schemes for the chat model, when the ranking is ready.
    Only for a question that asks for a ranking: in every prompt the small model
    dropped these names (a Taiwan fund, pharma funds) into unrelated answers
    such as "wht shud i do now" after a scan (2026-12-21 careless-user test).
    Other questions can still call rank_funds."""
    if question is not None and not markettools.parse_rank(question):
        return ""
    parts = []
    for period in (1, 3):
        r = marketdata.top(period, 10)
        if r.get("state") == "ready" and r.get("list"):
            rows = "; ".join(f"{x['name']} ({x['category']}) {x['ret']}%" for x in r["list"])
            parts.append(f"Top 10 active equity/hybrid schemes in India by {period}-year RETURN (not by AUM or size), Direct Growth, "
                         f"AMFI NAVs as of {r['asOf']}, from {r['total']} schemes: {rows}.")
    if not parts:
        return ("\nLive market data (AMFI): NOT AVAILABLE right now. If asked for top or best funds, say the live ranking "
                "isn't available at the moment and to try again shortly; do not list any schemes as a ranking.")
    return "\nLive market data (AMFI):\n" + "\n".join(parts)


SEV_RANK = {"high": 0, "medium": 1, "low": 2, "info": 3, "good": 4}


def rules_for_model(rules, max_issues=12, max_good=3):
    """The slice of the rulebook results the model gets: the most serious
    issues (with the 'meaning' text for the top 6) and a few strengths.
    Mirrors XRayRules.forModel in js/rules.js."""
    if not isinstance(rules, dict) or not isinstance(rules.get("triggered"), list):
        return rules
    t = [r for r in rules["triggered"] if isinstance(r, dict)]
    issues = [r for r in t if r.get("severity") not in ("good", "info")][:max_issues]
    good = [r for r in t if r.get("severity") == "good"][:max_good]
    keep = ("id", "check", "severity", "title", "finding")
    slim = [{**{k: r.get(k) for k in keep}, **({"meaning": r.get("meaning")} if i < 6 else {}), "action": r.get("action")}
            for i, r in enumerate(issues)]
    return {"total": rules.get("total"), "counts": rules.get("counts"), "issues": slim,
            "strengths": [{"id": r.get("id"), "check": r.get("check"), "finding": r.get("finding")} for r in good]}


def compact(analysis: dict) -> dict:
    """Trim the analysis to what the model needs, to save tokens."""
    a = dict(analysis or {})
    a.pop("benchmarks", None)
    if "rules" in a:
        a["rules"] = rules_for_model(a["rules"])
    return a


class Upstream:
    """One call to the model that another thread can cancel. When the visitor
    presses Stop or closes the page, the handler calls cancel(), which shuts
    the socket to the model, so the model server sees the disconnect and stops
    generating (vLLM, Ollama and TGI all abort a request whose client left)."""

    def __init__(self):
        self.lock = threading.Lock()
        self.conns = []
        self.cancelled = False

    def track(self, conn):
        with self.lock:
            self.conns.append(conn)
            if self.cancelled:
                self._kill(conn)

    def cancel(self):
        with self.lock:
            self.cancelled = True
            for c in self.conns:
                self._kill(c)

    @staticmethod
    def _kill(conn):
        sock = getattr(conn, "sock", None)
        if sock is not None:
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
        try:
            conn.close()
        except Exception:
            pass

    def opener(self):
        up = self

        class Tracked:
            def do_open(self, http_class, req, **kw):
                def make(*a, **k):
                    conn = http_class(*a, **k)
                    up.track(conn)
                    return conn
                return super().do_open(make, req, **kw)

        class HTTP(Tracked, urllib.request.HTTPHandler):
            pass

        class HTTPS(Tracked, urllib.request.HTTPSHandler):
            pass

        return urllib.request.build_opener(HTTP(), HTTPS())


class Cancelled(Exception):
    """The visitor left (Stop, Clear, closed the tab) before the answer came."""


# ---------------------------------------------------------------------------
# Chat question type. A GENERAL question ("what is an expense ratio?") gets a
# general answer with no portfolio data in the prompt at all. A PORTFOLIO
# question ("is my portfolio diversified?") gets general knowledge plus the
# investor's scan. Same rules as questionScope() in js/ai.js and
# AiService.questionScope() in the backend.
# ---------------------------------------------------------------------------
PERSONAL_RE = re.compile(
    r"\b(my|mine|our|ours|myself)\b"
    r"|\b(should|shall|must|would) i (buy|sell|keep|hold|invest|switch|redeem|stop|continue|add|exit|move|increase|reduce|start|put|change|worry|do)\b"
    r"|\bam i\b|\bdo i need\b|\bdo i (have|hold|own)\b|\bdid i\b|\bcan i afford\b"
    r"|\bi (have|hold|own|invested|bought)\b|\bi'?ve (invested|bought|got)\b|\bi'?m (invested|holding)\b"
    r"|\b(for|suit|suits|suitable for|right for|good for) me\b"
    r"|\bx-?ray\b|\bscan\b|\bscore\b|\breport\b|\b(this|the) portfolio\b|\bholdings?\b"
    r"|मेरा|मेरे|मेरी|मुझे|मैंने|हमारा|हमारे|हमारी|क्या मैं|मेरे लिए|पोर्टफोलियो"
    r"|મારું|મારો|મારા|મારી|મને|મેં|અમારું|અમારા|અમારી|શું હું|મારા માટે|પોર્ટફોલિયો",
    re.I)
# After a scan the chat greets "I've read your scan. Ask me anything about it", so a
# short question with no finance subject of its own ("how bad is it?", "can I retire
# at 50 with this?", "am I ok?") is about the scan (2026-12-21 retest: the model
# asked "what do you mean?" instead).
VAGUE_SCAN_RE = re.compile(r"\b(now|next|shud|should|improve|fix|what now|kya karu|kya karun|ab kya|"
                           r"it|this|that|these|things|everything|overall|situation|retire|retirement|on track|"
                           r"worried|worry|safe|okay|ok|fine|bad|good|doing)\b|\bcan i\b|\bhow am i\b|ये|यह|इसमें|આ\b", re.I)
FINANCE_TOPIC_RE = re.compile(r"\b(sip|elss|nav|ipo|etf|gold|silver|fd|tax|ltcg|stcg|nifty|sensex|index|mutual|stock|share|"
                              r"bond|ppf|nps|expense ratio|ter|debt fund|lumpsum|crypto|insurance|inflation|repo|rbi|sebi)\b", re.I)


def vague_about_scan(question: str) -> bool:
    q = (question or "").strip()
    return 0 < len(q.split()) <= 8 and bool(VAGUE_SCAN_RE.search(q)) and not FINANCE_TOPIC_RE.search(q)


FOLLOW_UP_RE = re.compile(r"^\s*(and|also|what about|how about|why|then|so|ok|okay|और|तो|क्यों|અને|તો|કેમ)\b", re.I)


def _holding_names(analysis) -> list:
    names = []
    for h in (analysis or {}).get("holdings") or []:
        n = str(h.get("name") or "").lower()
        words = [w for w in re.split(r"\s+", n) if w]
        key = " ".join(words[:2])
        if len(key) >= 6:
            names.append(key)
    return names


def is_personal(question: str, analysis=None) -> bool:
    q = (question or "").lower()
    if PERSONAL_RE.search(q):
        return True
    return any(n in q for n in _holding_names(analysis))


FOREIGN_MARKETS = [
    ("US", re.compile(r"\b(US|U\.S\.?|USA)\b"), re.compile(r"\b(united states|america|american|wall street|s&p ?500|nasdaq|dow jones)\b|अमेरिका|અમેરિકા", re.I)),
    ("UK", re.compile(r"\b(UK|U\.K\.)\b"), re.compile(r"\b(united kingdom|britain|british|england|ftse)\b", re.I)),
    ("Canada", None, re.compile(r"\bcanad(a|ian)\b", re.I)), ("Australia", None, re.compile(r"\baustralia(n)?\b", re.I)),
    ("Singapore", None, re.compile(r"\bsingapore\b", re.I)), ("UAE", re.compile(r"\bUAE\b"), re.compile(r"\b(dubai|abu dhabi|emirates)\b", re.I)),
    ("Japan", None, re.compile(r"\bjapan(ese)?\b", re.I)), ("China", None, re.compile(r"\bchin(a|ese)\b", re.I)),
    ("Germany", None, re.compile(r"\bgerman(y)?\b", re.I)), ("Europe", None, re.compile(r"\beurope(an)?\b", re.I)),
]


def market_of(question: str) -> str:
    """India unless the question names another country (same rule as marketOf in js/ai.js)."""
    q = question or ""
    if re.search(r"\bindia(n)?\b|भारत|ભારત", q, re.I):
        return "India"
    for name, exact, loose in FOREIGN_MARKETS:
        if (exact and exact.search(q)) or loose.search(q):
            return name
    return "India"


def market_note(history) -> str:
    last = next((str(m.get("content") or "") for m in reversed(history) if m.get("role") == "user"), "")
    m = market_of(last)
    if m == "India":
        return ("\nMARKET: INDIA. Answer for India: Indian mutual funds, Indian tax rules, RBI/SEBI/AMFI, ₹. "
                "'Top funds' means Indian schemes. Do not mention other countries' funds.")
    return (f"\nMARKET: {m.upper()}. The user named {m}: answer for {m}, not India, from general knowledge. "
            "Say that WealthGenix data covers Indian schemes only, so you cannot give exact current figures or a return ranking; do not invent returns. "
            "You may add one line on how an Indian investor can invest there (Indian international funds / fund of funds, within SEBI's overseas limits).")


def question_scope(messages, analysis) -> str:
    """'portfolio' or 'general' for the latest user message."""
    users = [str(m.get("content") or "") for m in messages if m.get("role") == "user"]
    if not users or not analysis:
        return "general"
    q = users[-1]
    if is_personal(q, analysis) or vague_about_scan(q):
        return "portfolio"
    # A short follow-up ("and the cost?", "why?") keeps the previous question's type.
    if len(users) > 1 and (len(q.split()) <= 5 or FOLLOW_UP_RE.search(q)):
        return "portfolio" if is_personal(users[-2], analysis) else "general"
    return "general"


SCAN_TOOL = {"type": "function", "function": {
    "name": "get_my_scan",
    "description": "The visitor's own portfolio scan (holdings, values, score, issues, goal). Call it ONLY when the question "
                   "is about the visitor's own money, investments, goal or situation but their scan is not in the prompt. "
                   "Never for a general question.",
    "parameters": {"type": "object", "properties": {}}}}

SCAN_NOTE = (" Only if the question is really about the investor's own money after all (however it is worded), "
             "call get_my_scan and answer it as a PORTFOLIO question from that data.")

SCOPE_NOTE = {
    "general": ("\nQUESTION TYPE: GENERAL. The latest question is about investing in general, not about this investor. "
                "Answer it from general knowledge (agent section 12) like a teacher. Do NOT mention the investor's portfolio, "
                "score, funds, holdings, goal, numbers, scan or report, and do not say 'in your case'."),
    "portfolio": ("\nQUESTION TYPE: PORTFOLIO. The latest question is about the investor's own money. Answer in this order: "
                  "1) one sentence of the general principle, 2) what their scan shows, using the matching item in "
                  "analysis.rules.issues (exact numbers and names), 3) what it means for their goal, 4) one next step "
                  "(the rule's action, an NJ option, or the free NJ partner call)."),
}
TAG = {"general": "(Question type: GENERAL)", "portfolio": "(Question type: PORTFOLIO)"}


HISTORY_TURNS = int(os.environ.get("XRAY_CHAT_HISTORY", "10"))  # messages of the conversation sent with a question


# Longest question a visitor may send (jenil 2026-12-21: "add some max limit of
# characters like user should not be able to enter anything above that limit").
# The chat boxes stop at the same number (js/charlimit.js); this refuses anything
# longer that is sent straight to the API. The chart data the app appends to a
# chart question (chatcharts.js modelNote) is not counted.
MAX_QUESTION = int(os.environ.get("XRAY_MAX_QUESTION", "500"))
CHART_NOTE = "\n\n(The app has drawn the chart"


def question_too_long(raw) -> bool:
    last = next((m for m in reversed(raw or []) if isinstance(m, dict) and m.get("role") == "user"), None)
    text = str((last or {}).get("content") or "").split(CHART_NOTE)[0].strip()
    return len(text) > MAX_QUESTION


def too_long_reply():
    return {"error": f"Question too long: please keep it under {MAX_QUESTION} characters.", "maxChars": MAX_QUESTION}


def chat_history(raw):
    """The conversation sent to the model with a new question: the last
    HISTORY_TURNS user/assistant messages. The question itself is kept up to
    2,000 characters, the previous answer up to 2,400 (a follow-up such as
    "explain the second point" needs it), and older answers up to 900: enough
    to follow the thread without paying for every old answer again on each
    question. ctxbudget.fit trims more if the model's window still runs short."""
    msgs = [{"role": m["role"], "content": str(m.get("content") or "")} for m in (raw or [])
            if isinstance(m, dict) and m.get("role") in ("user", "assistant")][-HISTORY_TURNS:]
    last_answer = max((i for i, m in enumerate(msgs) if m["role"] == "assistant"), default=-1)
    for i, m in enumerate(msgs):
        cap = 2000 if m["role"] == "user" else 2400 if i == last_answer else 900
        if len(m["content"]) > cap:
            m["content"] = m["content"][:cap].rstrip() + " …"
    return msgs


def tag_last_user(history, scope):
    """Append the question-type tag to the latest user turn: small models
    follow an instruction next to the question more reliably than one far
    up in the system prompt."""
    out = [dict(m) for m in history]
    for m in reversed(out):
        if m.get("role") == "user":
            m["content"] = f"{m.get('content') or ''}\n\n{TAG[scope]}"
            break
    return out


_connected = [-1e9, threading.Lock()]


def connect_ai():
    """With XRAY_LLM_MODEL=auto: find the address and a model that answers (aiserver.py)."""
    global BASE_URL, MODEL, MODEL_DESC, MODEL_NAME
    with _connected[1]:
        if MODEL.lower() not in aiserver.AUTO:
            return
        if time.monotonic() - _connected[0] < 30:
            return
        c = aiserver.connect(BASE_URL, API_KEY, MODEL)
        _connected[0] = time.monotonic()
        sys.stderr.write("".join(f"[x-ray] {line}\n" for line in aiserver.report(c)))
        if c["works"]:
            BASE_URL, MODEL = c["base"], c["model"]
            MODEL_DESC, MODEL_NAME = model_desc(), model_name_re()


def post_model(body, up, stream=False):
    """POST one /chat/completions request and return the open response.
    Adds the no-thinking switch, and drops it again (once, for good) if the
    endpoint rejects unknown fields."""
    global _extras_ok
    if MODEL.lower() in aiserver.AUTO:
        connect_ai()  # the AI server was down when this server started
        if MODEL.lower() in aiserver.AUTO:
            raise RuntimeError("no model on the AI server answers, see the lines above; next try in half a minute")
    body = dict(body)
    think = body.pop("_think", None)
    think = THINKING if think is None else bool(think)
    retried = body.pop("_ctx_retry", False)
    # Prompt + answer must fit the model's context window: trim old turns and
    # long tool results, and cap the answer budget (ctxbudget.py).
    sent, fitted = ctxbudget.fit(body, BASE_URL, API_KEY)
    log = chatlog.of(up)
    log.model("context: " + ctxbudget.describe(fitted))
    full = {"model": MODEL, "temperature": TEMPERATURE, "stream": False, **sent}
    if _extras_ok and (not think or THINKING_MODE == "auto"):
        full["chat_template_kwargs"] = {"enable_thinking": think}
    req = urllib.request.Request(
        BASE_URL + "/chat/completions",
        data=json.dumps(full).encode(),
        headers={"Content-Type": "application/json", **({"Accept": "text/event-stream"} if stream else {}),
                 **({"Authorization": f"Bearer {API_KEY}"} if API_KEY else {})},
        method="POST",
    )
    try:
        return up.opener().open(req, timeout=TIMEOUT)
    except urllib.error.HTTPError as e:
        if e.code in (400, 413, 422) and not up.cancelled:
            detail = e.read().decode("utf-8", "replace")[:500]
            if "chat_template_kwargs" in full and ("chat_template_kwargs" in detail or "extra" in detail.lower()
                                                  or "unrecognized" in detail.lower() or "enable_thinking" in detail):
                _extras_ok = False
                sys.stderr.write("[x-ray] endpoint rejects chat_template_kwargs; sending requests without it\n")
                return post_model({**body, "_think": think, "_ctx_retry": retried}, up, stream)
            if ctxbudget.too_long_error(detail) and not retried:
                # Our estimate was too low for this model: count tighter and try once more.
                ctxbudget.tighten()
                log.model(f"the model server said the prompt was too long ({detail[:160]!r}); trimmed more and asked again")
                return post_model({**body, "_think": think, "_ctx_retry": True}, up, stream)
            raise urllib.error.HTTPError(e.url, e.code, f"{e.reason}: {detail[:300]}", e.headers, None) from None
        raise


def strip_think(text):
    """The visible answer, without any Qwen reasoning. Handles a full
    <think>...</think> block, a reply that starts inside the reasoning and
    only has the closing tag (Qwen3 2507 thinking models), and a reply cut
    off mid-thought (no closing tag: nothing usable)."""
    text = answertext.think_tags(text or "")
    if "</think>" in text:
        text = text.rsplit("</think>", 1)[1]
    elif "<think>" in text:
        text = text.split("<think>", 1)[0]
    return text.strip()


def message_text(data):
    choice = (data.get("choices") or [{}])[0]
    return strip_think((choice.get("message") or {}).get("content"))


def think_for(question) -> bool:
    """Should the model think before answering this question? (XRAY_LLM_THINKING)"""
    if THINKING:
        return True
    return THINKING_MODE == "auto" and njdata.wants_thinking(question)


def llm(messages, max_tokens=900, json_mode=False, up=None, think=None):
    up = up or Upstream()
    t0 = time.time()
    body = {"messages": messages, "max_tokens": max_tokens + (THINK_EXTRA if think else 0), "_think": think}
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    try:
        with post_model(body, up) as r:
            data = aiserver.read(r)
    except urllib.error.HTTPError as e:
        # Some servers reject response_format; retry once without it.
        if json_mode and e.code in (400, 422) and not up.cancelled:
            return llm(messages, max_tokens, json_mode=False, up=up, think=think)
        raise
    text = message_text(data)
    if not text and not up.cancelled:
        # Empty answer: usually the reasoning used up the whole budget. One
        # more try with room to spare before the caller falls back.
        finish = ((data.get("choices") or [{}])[0]).get("finish_reason")
        sys.stderr.write(f"[x-ray] model returned no answer text (finish_reason={finish}); retrying once\n")
        chatlog.of(up).model(f"empty answer (finish_reason={finish}), asked once more without thinking")
        with post_model({**body, "max_tokens": max_tokens * 2, "_think": False}, up) as r:
            text = message_text(aiserver.read(r))
    if not text:
        raise RuntimeError("the model returned an empty answer")
    chatlog.of(up).model(f"answered without tools in {time.time() - t0:.1f} s ({'thinking on' if think else 'no thinking'}, "
                         f"budget {max_tokens} tokens) → {len(text)} chars")
    return text


def llm_stream(messages, max_tokens=300, up=None, think=None):
    """OpenAI-compatible streaming call. Opens the connection now (so errors
    surface before we answer the browser) and returns a generator of text
    pieces with any Qwen <think>...</think> block removed."""
    resp = post_model({"messages": messages, "max_tokens": max_tokens + (THINK_EXTRA if think else 0), "stream": True, "_think": think},
                      up or Upstream(), stream=True)

    def deltas():
        with resp:
            ctype = resp.headers.get("Content-Type", "")
            if "event-stream" not in ctype:  # server ignored stream=true
                yield message_text(aiserver.read(resp))
                return
            for raw in resp:
                line = raw.decode("utf-8", "replace").strip()
                if not line.startswith("data:"):
                    continue
                chunk = line[5:].strip()
                if chunk == "[DONE]":
                    break
                try:
                    choice = (json.loads(chunk).get("choices") or [{}])[0]
                except ValueError:
                    continue
                text = (choice.get("delta") or {}).get("content") or ""
                if text:
                    yield text

    def plain():
        objects = aiserver.ObjectText()
        for text in deltas():
            yield objects.feed(text)
        yield objects.feed("", last=True)

    def without_think():
        buf, thinking, started = "", False, False
        for text in plain():
            buf += text
            while buf:
                if thinking:
                    end = buf.find("</think>")
                    if end < 0:
                        buf = buf[-8:]
                        break
                    buf, thinking = buf[end + 8:], False
                    continue
                start = buf.find("<think>")
                if start >= 0:
                    out, buf, thinking = buf[:start], buf[start + 7:], True
                else:
                    keep = next((k for k in range(min(6, len(buf)), 0, -1) if "<think>".startswith(buf[-k:])), 0)
                    out, buf = (buf[:-keep], buf[-keep:]) if keep else (buf, "")
                if not started:
                    out = out.lstrip()
                    started = bool(out)
                if out:
                    yield out
                if start < 0:
                    break
        if buf and not thinking:
            yield buf.lstrip() if not started else buf

    return without_think()


def llm_raw(body, up=None):
    """One OpenAI-compatible /chat/completions call; returns the parsed JSON."""
    with post_model(body, up or Upstream()) as r:
        return aiserver.read(r)


# <tool_call>{...}</tool_call> is Qwen's call format. A small model also echoes a
# tool's definition back inside <tools>...</tools> (seen 2026-12-20 with a 4B Qwen
# in the E-Wealth chat: the visitor got the raw JSON schema of get_holdings).
TOOL_CALL_TEXT = re.compile(r"<(tool_call|tools)>\s*(\{.*?\})\s*(?:</\1>|$)", re.S)


def text_tool_calls(content):
    """Qwen writes tool calls as <tool_call>{"name": ..., "arguments": {...}}</tool_call>.
    vLLM started without --tool-call-parser hands that back as plain text
    instead of tool_calls; read them ourselves so the visitor never sees it."""
    calls, text = [], strip_think(content)
    found = [m.group(2) for m in TOOL_CALL_TEXT.finditer(text)]
    if not found:
        # Smaller models also write the call as a bare or ```json-fenced object.
        bare = re.search(r"\{.*\}", re.sub(r"```(?:json)?", "", text), re.S)
        if bare and re.search(r'"name"\s*:', bare.group(0)) and re.search(r'"(arguments|parameters)"\s*:', bare.group(0)):
            found = [bare.group(0)]
    calls = [{"id": f"call_tag_{i}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}
             for i, (name, args) in enumerate(answertext.tagged_calls(text))]
    for i, raw in enumerate(found if not calls else []):
        try:
            obj = json.loads(raw)
        except ValueError:
            continue
        if isinstance(obj, dict) and not obj.get("name") and isinstance(obj.get("function"), dict) and obj["function"].get("name"):
            # {"type": "function", "function": {"name": ..., "parameters": <JSON schema>}}: the model meant to call
            # this tool but wrote its definition; call it with its arguments if it gave any, else none.
            fn = obj["function"]
            obj = {"name": fn["name"], "arguments": fn.get("arguments") or {}}
        if isinstance(obj, dict) and obj.get("name"):
            args = obj.get("arguments") or obj.get("parameters") or {}
            calls.append({"id": f"call_text_{i}", "type": "function",
                          "function": {"name": obj["name"], "arguments": args if isinstance(args, str) else json.dumps(args)}})
    return calls


TOOL_RESULT_CHARS = int(os.environ.get("XRAY_TOOL_RESULT_CHARS", "12000"))


def tool_text(out):
    """A tool result as the model sees it, at most TOOL_RESULT_CHARS characters:
    one huge lookup (a whole book, long web pages) must not fill the model's
    context or slow every later round."""
    text = json.dumps(out, ensure_ascii=False)
    if len(text) <= TOOL_RESULT_CHARS:
        return text
    return text[:TOOL_RESULT_CHARS] + f" … [result cut at {TOOL_RESULT_CHARS} characters; ask a narrower question or use a filter for the rest]"


TOOL_NAMES = frozenset(re.findall(r'"name": "(\w+_\w+)"', json.dumps([njdata.TOOLS, markettools.TOOLS]))) | {"web_search", "fetch_page", "get_my_scan"}


@functools.lru_cache(maxsize=1)
def own_lines():
    """Our instructions to the model, never part of an answer (answertext)."""
    files = [p for d in ("shared", *APPS) for p in (ROOT / d / "agent").glob("*.md") if p.name != "RULES.md"]
    return answertext.instruction_lines(GUARDRAILS, njdata.CHAT_FORMAT, markettools.TOOL_NOTE, *(p.read_text("utf-8") for p in files))


def visible(text):
    """The part of the model's reply that is an answer for the visitor."""
    return answertext.only_answer(SPECIAL_TOKENS.sub("", strip_think(TOOL_CALL_TEXT.sub("", text or ""))), TOOL_NAMES, own_lines())


def llm_answer(messages, up=None, **kw):
    """llm() for a chat: asks once more when the reply held nothing to show."""
    text = visible(llm(messages, up=up, **kw))
    if not text and not (up and up.cancelled):
        text = visible(llm(messages + [{"role": "user", "content": answertext.PLAIN}], up=up, **kw))
    return text


class ToolsUnsupported(Exception):
    pass


def llm_with_tools(messages, tools, execute, up=None, max_rounds=4, max_tokens=500, tidy=None, think=None, check=None, ground=None):
    """Function-calling loop: the model asks for tools, we run them on NJ data
    (scoped to the session) and send the results back, until it answers.
    think: let the model reason first (complex questions only, see think_for).
    check(reply) -> what the answer left out (njdata.missing); if anything, the
    model gets ONE chance to rewrite the answer with the same tool results.
    ground() -> [(tool, args), ...]: the lookups a question about the person's own
    data needs (njdata.route). If the model answers such a question without
    calling any tool, its answer is not grounded (a small model then invents
    funds and SIPs): the server runs those lookups itself, adds them as tool
    results, and the model answers again from them.
    Returns (reply, trace). Raises ToolsUnsupported if the endpoint rejects
    `tools` (e.g. vLLM started without --enable-auto-tool-choice)."""
    msgs, trace = [dict(m) for m in messages], []
    budget = max_tokens + (THINK_EXTRA if think else 0)

    def final(extra):
        if extra:
            chatlog.of(up).model("asked to answer from what it has" if trace else "asked for a plain answer")
        body = {"messages": msgs + extra, "max_tokens": budget, "_think": think}
        text = visible(llm_raw(body, up)["choices"][0]["message"].get("content"))
        if not text and not (up and up.cancelled):  # the thinking used the whole budget, or nothing in it was an answer
            again = {**body, "messages": body["messages"] + [{"role": "user", "content": answertext.PLAIN}], "_think": False, "max_tokens": max_tokens}
            text = visible(llm_raw(again, up)["choices"][0]["message"].get("content"))
        return text

    log = chatlog.of(up)
    step = [0]

    def rounds(n, first):
        for i in range(n):
            body = {"messages": msgs, "max_tokens": budget, "tools": tools, "tool_choice": "auto", "_think": think}
            t0 = time.time()
            step[0] += 1
            try:
                data = llm_raw(body, up)
            except urllib.error.HTTPError as e:
                if first and i == 0 and e.code in (400, 404, 422, 500, 501):
                    raise ToolsUnsupported(str(e))
                raise
            msg = data["choices"][0]["message"]
            calls = msg.get("tool_calls") or text_tool_calls(msg.get("content"))
            took = f"round {step[0]} ({time.time() - t0:.1f} s{', thinking on' if think else ''})"
            if not calls and first and i == 0 and not trace and ground:
                plan = [(n, a) for n, a in (ground() or []) if n]
                if plan:
                    log.model(f"{took} → answered without looking anything up; the server looked up "
                              + ", ".join(n for n, _ in plan) + " and asked again")
                    calls = [{"id": f"call_ground_{k}", "type": "function",
                              "function": {"name": n, "arguments": json.dumps(a)}} for k, (n, a) in enumerate(plan)]
                    msg = {"content": ""}
                    took = None
            if not calls:
                text = visible(msg.get("content"))
                log.model(f"{took} → wrote the answer ({len(text)} chars)" if text else f"{took} → empty answer, asking once more")
                return text or final([])
            if took:
                log.model(f"{took} → asked for " + ", ".join(str((c.get("function") or {}).get("name")) for c in calls))
            msgs.append({"role": "assistant", "content": "" if not msg.get("tool_calls") else strip_think(msg.get("content") or ""), "tool_calls": calls})
            fresh = 0
            for tc in calls:
                fn = tc.get("function") or {}
                name, args = fn.get("name"), fn.get("arguments")
                if tidy:
                    name, args = tidy(name, args)
                elif not isinstance(args, dict):
                    try:
                        args = json.loads(args or "{}")
                    except ValueError:
                        args = {}
                if any(t["name"] == name and t["args"] == args for t in trace):
                    out = {"note": "You already have this result above. Do not call it again; answer the question now."}
                else:
                    out, fresh = execute(name, args), fresh + 1
                    trace.append({"name": name, "args": args})
                msgs.append({"role": "tool", "tool_call_id": tc.get("id") or name, "name": name,
                             "content": tool_text(out)})
            if not fresh:
                break  # a model stuck repeating the same lookup: make it answer
        return final([{"role": "user", "content": "Answer now from the tool results above, in the structured format and at the answer length asked for (lists or a table where there are several items). Do not call any tool."}])

    reply = rounds(max_rounds, True)
    miss = check(reply) if check and reply else []
    if miss and not (up and up.cancelled):
        # Self-check: the answer skipped part of the question. One rewrite, then keep the better one.
        log.add("Self-check", f"the answer missed {', '.join(map(str, miss))}; asked the model for one corrected answer")
        msgs.append({"role": "assistant", "content": reply})
        msgs.append({"role": "user", "content": njdata.repair_note(miss)})
        fixed = rounds(2, False)
        if fixed and len(check(fixed)) < len(miss):
            reply = fixed
        log.add("Self-check", "kept the corrected answer" if reply is fixed else "kept the first answer (the rewrite was not better)")
    return reply, trace


# ---------------------------------------------------------------------------
# Small-model hygiene. A small or quantised model often ignores the format
# rules: it writes markdown, echoes the "(Question type: ...)" tag, leaks chat
# special tokens, says "Assistant:", repeats a sentence, wraps JSON in prose
# with trailing commas, and returns fields in the wrong shape. Everything the
# model writes passes through these before the visitor sees it.
# ---------------------------------------------------------------------------
SPECIAL_TOKENS = re.compile(r"<\|[a-z_]{2,20}\|>|</?s>|\[/?INST\]", re.I)
ECHO_TAG = re.compile(r"\(?\s*(Question type:\s*(GENERAL|PORTFOLIO)|ANSWER LENGTH[^:\n]{0,30}:\s*(SHORT|MEDIUM|DETAILED)\.?)\s*\)?", re.I)
ROLE_PREFIX = re.compile(r"^\s*(assistant|wealthgenix|answer|response|ai)\s*:\s*", re.I)
SENT_SPLIT = re.compile(r"(?<=[.!?।])\s+")


def _norm_sentence(x):
    return re.sub(r"\W+", " ", x.lower()).strip()


# The visitor never sees which model runs underneath (jenil, 2026-12-16): a
# model that names itself ("I am Qwen, made by Alibaba Cloud") or its id is
# shown as LABEL instead. Applied to every line of the chat and the report.
# "org/name:tag" is hidden as a whole and as "name".
def model_name_re():
    own = [re.escape(x) for x in dict.fromkeys((MODEL, MODEL.split("/")[-1].split(":")[0])) if len(x) >= 4 and x.lower() not in ("model", "default", "auto")]
    return re.compile(r"(?i)\b(?:" + "|".join([r"qwen[\w\-]*(?:\.\d[\w\-]*)*",
    r"(?:meta-?)?llama[\s-]?\d[\w.\-]*", r"llama\b(?=\s*(?:,|\.|model|ai\b|$))", r"(?:gemma|mi[sx]tral|deepseek|chatgpt|gpt-?\d|gpt-oss|kimi|chatglm|glm-?\d|phi-\d|sarvam)(?:[\w.\-]*\w)?",
    r"(?:gemini|claude)(?:[\s-]\d[\w.\-]*|\b)"] + own) + r")")


MODEL_NAME = model_name_re()
# "I was trained by Google": a maker is hidden only where the sentence says who made the AI
# (Google, Meta and Microsoft are also shares people ask about).
MADE_BY = re.compile(r"(?i)\b((?:trained|developed|created|made|built|designed)\s+by)\s+(?:the\s+\w+\s+team\s+at\s+)?"
                     r"(?:openai|google(?:\s+deepmind)?|meta(?:\s+ai)?|anthropic|microsoft|mistral(?:\s+ai)?|deepseek|moonshot(?:\s+ai)?|zhipu(?:\s+ai)?)\b")
MODEL_MAKER = re.compile(r"(?i)\b(?:alibaba(?:\s+(?:cloud|group))?|tongyi(?:\s+qianwen)?)\b")


def hide_model(line):
    """LABEL in place of the underlying model's name, id or maker."""
    line = MADE_BY.sub(r"\1 NJ", line)
    if not MODEL_NAME.search(line) and not re.search(r"(?i)tongyi", line):
        return line
    return MODEL_MAKER.sub("NJ", MODEL_NAME.sub(LABEL, line))


def clean_line(line, md=False):
    """One line of the model's answer, tidied for display. Raw objects of the AI
    server (aiserver.ObjectText should have read them) are cut, never shown.
    md=False: markdown to plain text (report fields).
    md=True: the chat's small markdown subset is kept so the browser (js/md.js)
    can show lists, tables and bold: bullets become "- ", headings become a
    "### " line, italics, inline code and stray markup are dropped."""
    raw = aiserver.OBJECT_TRACE.search(line)
    if raw:
        line = line[:raw.start()]
    head = re.match(r"^\s{0,3}#{1,6}\s*(.*?)\s*#*\s*$", line)
    if head and line.lstrip().startswith("#"):
        line = ("### " if md and head.group(1) else "") + head.group(1)        # headings
    line = re.sub(r"^\s*[*+•▪◦-]\s+", "- " if md else "• ", line)              # bullets
    if not md:
        line = re.sub(r"(\*\*|__)(.+?)\1", r"\2", line)                       # bold
    line = re.sub(r"(?<![\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\w*])", r"\1", line)  # italics
    line = re.sub(r"`([^`\n]+)`", r"\1", line)                                # inline code
    line = re.sub(r"\[([^\]]+)\]\((https?://[^)]+)\)", r"\1 (\2)", line)     # links
    return hide_model(line).rstrip()


# A phrase said three or more times in a row ("... के बारे में आईडी आई निवेश के वितरण ..." x 60):
# a small model stuck in a loop in Hindi, where the sentence check below never fires. Keep it once.
PHRASE_LOOP = re.compile(r"(.{20,200}?)(?:\s*\1){2,}.*", re.S)


def clean_reply(text, md=False):
    """The model's answer, cleaned for display (see the note above). md=True
    for the chat: lists, tables and bold stay (see clean_line)."""
    text = visible(text)
    text = re.sub(r"```[a-z]*\n?|```", "", text)
    text = ECHO_TAG.sub("", text)
    text = ROLE_PREFIX.sub("", text)
    text = PHRASE_LOOP.sub(lambda m: m.group(1).rstrip(" ,") + " …" if re.search(r"[^\W\d_]{3}", m.group(1)) else m.group(0), text)
    out, seen = [], set()
    for line in text.split("\n"):
        line = clean_line(line, md)
        if re.fullmatch(r"\s*\d{1,2}[.)]\s*", line):
            continue  # an empty numbered item ("5.") from a small model that ran out of things to say
        if line.strip() == "" or re.fullmatch(r"\s*([-*_=]\s*){3,}", line):
            if out and out[-1] != "":
                out.append("")
            continue
        kept = []
        for sent in SENT_SPLIT.split(line):
            key = _norm_sentence(sent)
            if len(key) > 12 and key in seen:
                continue  # a sentence the model already said: repetition loop
            seen.add(key)
            kept.append(sent)
        if kept:
            out.append(" ".join(kept))
    return "\n".join(out).strip()


class StreamCleaner:
    """clean_reply for a streamed answer: lets text through a sentence (or a
    line) at a time, so a tag, a token or a repeated sentence is caught before
    it reaches the visitor."""

    def __init__(self, md=False):
        self.buf, self.seen, self.started, self.sep, self.md = "", set(), False, "", md

    def _emit(self, chunk, final=False):
        out = []
        for raw in re.split(r"(\n)", chunk):
            if raw == "\n":
                self.sep = "\n" if self.sep in ("", " ") else "\n\n"
                continue
            piece = SPECIAL_TOKENS.sub("", raw)
            piece = ECHO_TAG.sub("", re.sub(r"```[a-z]*|```", "", piece))
            if not self.started:
                piece = ROLE_PREFIX.sub("", piece)
            line = clean_line(piece, self.md)
            if re.fullmatch(r"\s*([-*_=]\s*){3,}", line):
                continue  # a horizontal rule
            for sent in SENT_SPLIT.split(line):
                key = _norm_sentence(sent)
                if not key:
                    if sent.strip() and self.started:
                        # punctuation, an emoji or a table's |---| row: on its own line if it started one
                        out.append((self.sep or " ") + sent.strip())
                        self.sep = ""
                    continue
                if len(key) > 12 and key in self.seen:
                    continue  # a repeated sentence
                self.seen.add(key)
                out.append((self.sep or " " if self.started else "") + sent.strip())
                self.started, self.sep = True, ""
        return "".join(out)

    def feed(self, text):
        self.buf += text
        # Cut after the last sentence end or newline that is not inside a possible tag/token.
        cut = max(self.buf.rfind("\n") + 1, max((m.end() for m in SENT_SPLIT.finditer(self.buf)), default=0))
        hold = min([i for i in (self.buf.rfind("("), self.buf.rfind("<|")) if i >= 0 and ")" not in self.buf[i:] and "|>" not in self.buf[i:]] or [len(self.buf)])
        cut = min(cut, hold)
        if cut <= 0:
            return ""
        chunk, self.buf = self.buf[:cut], self.buf[cut:]
        return self._emit(chunk)

    def flush(self):
        chunk, self.buf = self.buf, ""
        return self._emit(chunk, final=True).rstrip()


def parse_json(text: str) -> dict:
    """The JSON object in the model's answer, forgiving the usual small-model
    slips: prose around it, ``` fences, trailing commas, smart quotes."""
    text = strip_think(text)
    text = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.M).strip()
    m = re.search(r"\{.*\}", text, flags=re.S)
    raw = m.group(0) if m else text
    try:
        return json.loads(raw)
    except ValueError:
        fixed = re.sub(r",\s*([}\]])", r"\1", raw).replace("\u201c", '"').replace("\u201d", '"')
        return json.loads(fixed)


def _plain(v, join=" "):
    """A string field from whatever shape the model used (list, number, dict)."""
    if v is None:
        return ""
    if isinstance(v, list):
        return join.join(_plain(x) for x in v if _plain(x))
    if isinstance(v, dict):
        return _plain(v.get("text") or v.get("value") or " ".join(_plain(x) for x in v.values()))
    return clean_reply(str(v)).replace("\n", " ").strip()


def normalise_xray(ai):
    """Keep only well-formed fields of the AI report; the browser fills the rest
    from the offline writer, so a sloppy answer never breaks the report."""
    if not isinstance(ai, dict):
        raise ValueError("the model's report is not a JSON object")
    out = {}
    for k in ("headline", "summary", "nj_message", "partner_pitch", "data_note"):
        v = _plain(ai.get(k))
        if v:
            out[k] = v
    for k in ("insights", "facts"):
        if isinstance(ai.get(k), dict):
            d = {str(kk): _plain(vv) for kk, vv in ai[k].items() if _plain(vv)}
            if d:
                out[k] = d
    acts = []
    for a in ai.get("actions") or [] if isinstance(ai.get("actions"), list) else []:
        if isinstance(a, str) and _plain(a):
            acts.append({"title": _plain(a), "why": ""})
        elif isinstance(a, dict) and _plain(a.get("title") or a.get("action")):
            acts.append({"title": _plain(a.get("title") or a.get("action")), "why": _plain(a.get("why") or a.get("reason") or a.get("detail"))})
    if acts:
        out["actions"] = acts[:3]
    if isinstance(ai.get("reasons"), list):
        out["reasons"] = [_plain(x) for x in ai["reasons"]]
    if not out.get("headline"):
        raise ValueError("the model's report has no headline")
    return out


def normalise_doc(ai):
    if not isinstance(ai, dict) or not _plain(ai.get("message")):
        raise ValueError("the model's document help has no message")
    as_list = lambda v: [_plain(x) for x in v if _plain(x)] if isinstance(v, list) else [x.strip() for x in re.split(r"[,;\n]", _plain(v)) if x.strip()]  # noqa: E731
    return {"message": _plain(ai.get("message")), "needs": as_list(ai.get("needs")), "upload": as_list(ai.get("upload"))}


class SiteServer(ThreadingHTTPServer):
    daemon_threads = True
    request_queue_size = 128  # default 5: a busy moment would refuse visitors

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], (ConnectionError, TimeoutError)):  # a closed tab is no error
            super().handle_error(request, client_address)


class Handler(SimpleHTTPRequestHandler):
    server_version, sys_version = "WealthGenix", ""
    app = "general"  # one of APPS; serve() makes a handler per app
    timeout = 120  # a client that stops sending (or reading) can't hold a thread for ever

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def visitor(self):
        """The visitor's address for rate limits, or None when it can't be known:
        behind a reverse proxy it is the last X-Forwarded-For entry (the one the
        proxy added); a proxy that adds none would make everyone look the same."""
        ip = self.client_address[0]
        try:
            near = not ipaddress.ip_address(ip).is_global
        except ValueError:
            near = True
        if not near:
            return ip
        return (self.headers.get("X-Forwarded-For") or "").split(",")[-1].strip() or None

    def limited(self, kind):
        """True (and a 429 is sent) when this visitor has used up the limit."""
        who = self.visitor()
        if who is None or LIMITS[kind].allow(who):
            return False
        self.send_json(429, {"error": "Too many requests. Please wait a few minutes and try again."})
        return True

    def send_header(self, keyword, value):
        if keyword.lower() == "cache-control":
            self._cache_set = True
        super().send_header(keyword, value)

    def end_headers(self):
        # Static JS/CSS had no Cache-Control, so browsers kept using old copies
        # after a git pull (the new role pages never loaded). Revalidate every
        # time: unchanged files still come back as a cheap 304.
        if not getattr(self, "_cache_set", False):
            self.send_header("Cache-Control", "no-cache")
        self._cache_set = False
        https = (self.headers.get("X-Forwarded-Proto", "") if getattr(self, "headers", None) else "").lower() == "https"
        for k, v in webguard.security_headers(getattr(self, "_page", None), os.environ.get("XRAY_BACKEND_URL", "").strip().rstrip("/"), https).items():
            self.send_header(k, v)
        self._page = None
        super().end_headers()

    def log_message(self, fmt, *args):
        line = re.sub(r"([?&]mfc=)\S*", r"\1...", fmt % args)  # the way back from MF Central
        sys.stderr.write("[x-ray] " + line + "\n")

    def send_json(self, code, payload):
        if isinstance(payload, dict) and isinstance(payload.get("error"), str):
            payload = {**payload, "error": hide_model(payload["error"])}  # an upstream error can name the model
        raw = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(raw)

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        if not 0 <= length <= MAX_BODY:
            raise OverflowError("body too large")
        return json.loads(self.rfile.read(length) or b"{}")

    def client_gone(self):
        """True once the browser has closed the connection (Stop, Clear, a
        newer question, or the tab was closed). The request body has been read,
        so a readable socket here can only mean the other side hung up."""
        try:
            ready, _, _ = select.select([self.connection], [], [], 0)
            if not ready:
                return False
            return self.connection.recv(1, socket.MSG_PEEK) == b""
        except (BlockingIOError, InterruptedError):
            return False
        except (OSError, ValueError):
            return True

    def model_events(self, work, log=None):
        """Run work(up, emit) on a worker thread and yield what it emits. While
        waiting for the model, keep checking whether the browser is still
        there; if it left, cancel the upstream call and raise Cancelled."""
        events, up = queue.Queue(), Upstream()
        up.log = log

        def run():
            try:
                work(up, lambda kind, value=None: events.put((kind, value)))
                events.put(("end", None))
            except Exception as e:  # noqa: BLE001 - handed to the request thread
                events.put(("error", e))

        threading.Thread(target=run, daemon=True, name="model-call").start()
        try:
            while True:
                try:
                    kind, value = events.get(timeout=0.25)
                except queue.Empty:
                    if self.client_gone():
                        raise Cancelled()
                    continue
                if kind == "error":
                    if up.cancelled:
                        raise Cancelled()
                    raise value
                yield kind, value
                if kind == "end":
                    return
        finally:
            # Covers Stop, a broken pipe while writing, and errors: whatever
            # ended this request, the model stops working on it.
            up.cancel()

    def ask_model(self, messages, **kw):
        """Blocking model call that is dropped as soon as the browser leaves."""
        def work(up, emit):
            emit("text", llm(messages, up=up, **kw))
        for kind, value in self.model_events(work):
            if kind == "text":
                return value
        raise RuntimeError("no answer from the model")

    def stream_chat(self, messages, max_tokens=450, tail="", think=None):
        """Stream the model's answer to the browser as plain text, piece by
        piece. The browser never sees the model URL or key. If the visitor
        presses Stop the upstream call is cancelled, so the model stops too."""
        def work(up, emit):
            raw, opened, cleaner = llm_stream(messages, max_tokens=max_tokens, up=up, think=think), False, StreamCleaner(md=True)

            def cleaned():
                for piece in raw:
                    yield cleaner.feed(piece)
                yield cleaner.flush()
            for piece in cleaned():
                if up.cancelled:
                    return
                if not opened:
                    if not piece.strip():
                        continue
                    emit("open")  # first real words: errors before this become a 502
                    opened = True
                emit("text", piece)
            if not opened and not up.cancelled:
                # The stream ended without any answer text (e.g. all reasoning):
                # ask once more without streaming, with room to spare.
                self.log_message("chat stream had no answer text; retrying without streaming")
                text = clean_reply(llm(messages, max_tokens=max_tokens * 2, up=up), md=True)
                if not text:
                    raise RuntimeError("the model's answer was empty after cleaning")
                emit("open")
                emit("text", text)

        events = self.model_events(work)
        try:
            for kind, _ in events:
                if kind in ("open", "end"):
                    break
        except Cancelled:
            self.log_message("chat stopped by the visitor before the model answered")
            return
        except Exception as e:
            self.log_message("AI stream error: %r", e)
            return self.send_json(502, AI_DOWN)
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()  # HTTP/1.0: the body ends when the connection closes
        try:
            for kind, piece in events:
                if kind == "text":
                    self.wfile.write(piece.encode("utf-8"))
                    self.wfile.flush()
            if tail:  # e.g. the web sources the answer came from
                self.wfile.write(tail.encode("utf-8"))
                self.wfile.flush()
        except (Cancelled, BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            self.log_message("chat stopped by the visitor; model call cancelled")
        except Exception as e:
            self.log_message("AI stream broke: %r", e)
        finally:
            events.close()  # runs model_events' finally: cancels the upstream call

    def chat_tools(self, question, scope, analysis, log=chatlog.NULL):  # noqa: C901
        """Tools for the General chat: AMFI rankings and fund lookups always;
        web search for general questions when a search backend is set (only
        the question is ever searched, never portfolio details)."""
        tools, web = list(markettools.TOOLS), None
        # The question looked general, but a visitor with a scan can word a
        # personal question in ways no keyword list foresees ("how bad is it?",
        # "can I retire at 50?"). The model can then fetch the scan itself.
        scan_tool = bool(analysis) and scope != "portfolio"
        if scan_tool:
            tools.append(SCAN_TOOL)
        if websearch.configured() and scope != "portfolio":
            web = self.web_tools(question, websearch.private_terms(analysis))
            tools += websearch.TOOLS
        web_names = {t["function"]["name"] for t in websearch.TOOLS}

        def execute(name, args):
            if not isinstance(args, dict):
                try:
                    args = json.loads(args or "{}")
                except (TypeError, ValueError):
                    args = {}
            if name in markettools.NAMES:
                out = markettools.run(name, args)
            elif name == "get_my_scan" and scan_tool:
                out = {"note": "The investor's own scan. The question is about their money after all: answer as a "
                               "PORTFOLIO question with these exact names and numbers.",
                       "analysis": compact(analysis)}
            elif name in web_names and web:
                out = web(name, args)
            else:
                out = {"error": f"No tool named {name}. Available: " + ", ".join(t["function"]["name"] for t in tools)}
            log.tool(name, args, out)
            return out
        execute.web = web
        return tools, execute

    def tool_chat(self, messages, tools, execute, budget, think, check, tail, stream, log=chatlog.NULL, web_pre=False, rank_ctx=False):
        """The General chat's answer: the model may call tools first, then
        writes the answer, which gets one self-check rewrite if it skipped part
        of the question. An endpoint without function calling answers from the
        data already in the prompt. Streamed requests get the finished answer
        sent in small pieces (the browser shows it as it arrives)."""
        def work(up, emit):
            try:
                reply, trace = llm_with_tools(messages, tools, execute, up=up, max_tokens=budget, think=think, check=check)
            except ToolsUnsupported:
                log.add("Note", "the model endpoint has no function calling: answering from the data in the prompt")
                reply, trace = llm_answer(messages, max_tokens=budget, up=up, think=think), []
                miss = check(reply) if reply else []
                if miss and not up.cancelled:
                    fixed = llm_answer(messages + [{"role": "assistant", "content": reply}, {"role": "user", "content": njdata.repair_note(miss)}],
                                max_tokens=budget, up=up, think=think)
                    if fixed and len(check(fixed)) < len(miss):
                        reply = fixed
            emit("done", (reply, trace))
        try:
            reply, trace = None, []
            for kind, value in self.model_events(work, log):
                if kind == "done":
                    reply, trace = value
                    break
        except Cancelled:
            log.finish(error="the visitor pressed Stop or left before the model answered (model call cancelled)")
            return
        except Exception as e:
            log.finish(error=f"model call failed: {e!r}. The chat shows 'AI server not responding'")
            return self.send_json(502, AI_DOWN)
        text = clean_reply(reply or "", md=True)
        if not text:
            log.finish(error="the model's answer was empty after cleaning; the chat shows 'AI server not responding'")
            return self.send_json(502, {"error": "the model's answer was empty after cleaning"})
        web = getattr(execute, "web", None)
        if not tail and web is not None and web.found:
            tail = websearch.sources_line(web.found[-1])
        log.finish(text + tail, "streamed" if stream else "", source=chatlog.source_line(MODEL_DESC, trace, web_pre, rank_ctx))
        if not stream:
            return self.send_json(200, {"reply": text + tail, "model": LABEL, "web": bool(tail), "tools": trace})
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()
        try:
            pieces = re.findall(r"\S+\s*|\s+", text + tail)
            for i in range(0, len(pieces), 6):
                self.wfile.write("".join(pieces[i:i + 6]).encode("utf-8"))
                self.wfile.flush()
                time.sleep(0.012)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            self.log_message("chat stopped by the visitor")

    def web_note(self, question, scope, web_text, res):
        """What happened about web search for this question, for the chat log."""
        if scope == "portfolio":
            return "not used (question about their own portfolio: nothing is ever searched)"
        if not websearch.needs_web(question):
            return "not searched up front (not a live-market question); the model may still call web_search" if websearch.configured() \
                else "not needed for this question (no search backend set up)"
        if res is None:
            return ("needed, but NOT searched: the question has private details" if websearch.configured()
                    else "needed, but no search backend is set up (XRAY_SEARCH_PROVIDER): the model is told it has no live data")
        if not res.get("ok"):
            return f"searched \"{res.get('query')}\" but it failed: {res.get('error')}"
        return f"searched \"{res.get('query')}\" → {len(res.get('results') or [])} results given to the model"

    def web_context(self, question, private):
        """Live web results for a general market question (IPOs, stocks, rates,
        news). Returns (prompt text, sources line, result). Only the visitor's
        question is ever sent to the search provider: see websearch.py."""
        if not websearch.needs_web(question):
            return "", "", None
        q = websearch.safe_query(question, private)
        if q is None or not websearch.configured():
            self.log_message("web: %s", "question not sent (private details)" if q is None else "no search backend, answering without live data")
            return (websearch.NO_LIVE_AUM if websearch.is_aum(question) else websearch.NO_LIVE_DATA), "", None
        res = websearch.gather(websearch.india_bias(q, market_of(question)))
        if not res.get("ok"):
            self.log_message("web: %s", res.get("error"))
        return websearch.prompt_block(res), websearch.sources_line(res), res

    def web_tools(self, question, private):
        """web_search / fetch_page for the tool loop. The query is the visitor's
        question (the model's own wording only if it adds no new words), and
        fetch_page opens only links that this search returned."""
        seen, found = [], []

        def run(name, args):
            if name == "web_search":
                q = websearch.model_query(str((args or {}).get("query") or ""), question, private)
                if q is None:
                    return {"error": "Web search is only for general market questions, never for client or portfolio details."}
                res = websearch.search(websearch.india_bias(q, market_of(question)))
                seen.extend(r["url"] for r in res.get("results", []))
                if res.get("ok"):
                    found.append(res)
                return {k: res.get(k) for k in ("ok", "error", "query", "searched", "results") if res.get(k) is not None}
            return websearch.fetch_page(str((args or {}).get("url") or ""), seen)
        run.found = found
        return run

    # ------------------------------------------------------------ NJ roles
    # MOCK NJ data API for the E-Wealth client and Partner roles (njdata.py,
    # mock/nj-book.json). The host app (NJ E-Wealth / Partner Desk) passes a
    # session token; every lookup is limited to what that session may see.
    # ------------------------------------------------------------ accounts
    # Mobile OTP login and saved scans (accounts.py, SQLite): /api/v1/auth/*, /api/v1/scans.
    def account_api(self, method, path, body=None):
        auth = self.headers.get("Authorization", "")
        chats = re.fullmatch(r"/api/v1/chats(/.*)?", path)
        if not (chats or path.startswith("/api/v1/auth/") or path == "/api/v1/scans" or path.startswith("/api/v1/scans/")):
            return False
        try:
            if chats:  # saved chats (chatstore.py)
                owner = f"user:{account_store().require(auth)['id']}"
                out = chat_store().handle(method, chats.group(1) or "", body or {}, owner)
            elif method == "DELETE" and path == "/api/v1/auth/me":
                user = account_store().require(auth)
                out = account_store().handle(method, path, {}, auth)
                if out and out[0] == 200:
                    chat_store().forget(f"user:{user['id']}")
            else:
                out = account_store().handle(method, path, body or {}, auth)
        except accounts.ApiError as e:
            out = (e.status, {"error": e.message})
        except Exception as e:  # noqa: BLE001 - database trouble: tell the browser, keep the server up
            self.log_message("accounts error: %r", e)
            out = (500, {"error": "Could not reach the scan database"})
        status, payload = out or (404, {"error": "not found"})
        self.send_json(status, payload)
        return True

    # ------------------------------------------------------------ MF Central
    def mfc_api(self, path, body):
        """Live holdings from MF Central with the investor's approval (mfcentral.py)."""
        if not mfcentral.configured():
            return self.send_json(503, {"error": "MF Central is not available right now. Please try again later."})
        try:
            if path == "/api/mfc/start":
                return self.send_json(200, mfcentral.start(body.get("pan"), body.get("mobile"), body.get("consent"),
                                                            self.headers.get("Origin")))
            out = mfcentral.finish(body.get("id"), body.get("qr"))
        except mfcentral.MfcError as e:
            if e.detail:
                self.log_message("MF Central: %s", e.detail)
            return self.send_json(e.status, {"error": e.message})
        except Exception as e:  # noqa: BLE001 - settings or an unexpected answer; the type only, it could quote holdings
            self.log_message("MF Central: %s", type(e).__name__)
            return self.send_json(502, {"error": "MF Central is not available right now. Please try again later."})
        if os.environ.get("XRAY_LIVE_DATA", "1") != "0":
            try:
                codes = marketdata.isin_codes({h["isin"] for h in out["holdings"]})
                for h in out["holdings"]:
                    h["code"] = codes.get(h["isin"])
            except (OSError, ValueError) as e:
                self.log_message("AMFI scheme list: %r", e)
        return self.send_json(200, out)

    def nj_scope(self, body=None):
        auth = self.headers.get("Authorization", "")
        token = (body or {}).get("token") or (auth[7:] if auth.lower().startswith("bearer ") else "")
        return njdata.resolve_session(APPS[self.app]["role"], token)  # never a role the request asks for

    def nj_chats(self, method, path, body=None):
        """Saved chats of an E-Wealth client or a partner (chatstore.py). A partner's request names
        the client that is open (?client=C2001; none = the whole book) and sees only that list."""
        m = re.fullmatch(r"/api/nj/chats(/.*)?", path)
        if not m:
            return False
        try:
            scope = self.nj_scope()
        except njdata.AccessDenied as e:
            self.send_json(401, {"error": str(e)})
            return True
        client = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("client", [""])[0]
        try:
            out = chat_store().handle(method, m.group(1) or "", body or {}, *chat_owner(scope, client))
        except njdata.AccessDenied as e:
            out = (403, {"error": str(e)})
        except Exception as e:  # noqa: BLE001 - database trouble: the chat goes on, unsaved
            self.log_message("chats error: %r", e)
            out = (500, {"error": "Could not reach the chat database"})
        self.send_json(*out)
        return True

    def nj_get(self, path):
        if path == "/api/nj/demo-logins":
            if FLAVOR == "user":
                return self.send_error(404)
            data = njdata.book()
            shown = {p["id"] for p in data["partners"] if p.get("demo", True)}
            note = "MOCK demo sessions. Production: NJ E-Wealth / Partner Desk pass a signed SSO token."
            return self.send_json(200, {"note": note, "partners": [{"name": p["name"], "firm": p["firm"], "city": p["city"], "token": p["token"]} for p in data["partners"] if p["id"] in shown]}
                                  if APPS[self.app]["role"] == "partner" else {"note": note, "ewealth": [{"name": c["profile"]["name"], "partner": c["partner"], "token": c["ewealthToken"]} for c in data["clients"] if c.get("ewealthToken") and c["partner"] in shown]})
        try:
            scope = self.nj_scope()
        except njdata.AccessDenied as e:
            return self.send_json(401, {"error": str(e)})
        try:
            if path == "/api/nj/me":
                out = {"role": scope["role"], "partner": njdata.partner_of(scope), "asOf": njdata.book()["asOf"], "mock": True}
                if scope["role"] == "partner":
                    out["overview"] = njdata.run_tool(scope, "book_overview", {})
                    out["clients"] = [njdata.client_card(c) for c in njdata._clients_in_scope(scope)]
                else:
                    out["client"] = njdata.public_client(njdata.get_client(scope, None))
                return self.send_json(200, out)
            if path.startswith("/api/nj/clients/"):
                cid = path.rsplit("/", 1)[1]
                return self.send_json(200, njdata.public_client(njdata.get_client(scope, cid)))
        except njdata.AccessDenied as e:
            return self.send_json(403, {"error": str(e)})
        return self.send_json(404, {"error": "not found"})

    def nj_ask(self, body):
        """Grounded Q&A for the E-Wealth client and Partner roles.
        With a model: function calling over the NJ data tools.
        Without one: the rules-based router runs the same tools and writes the answer."""
        try:
            scope = self.nj_scope(body)
        except njdata.AccessDenied as e:
            return self.send_json(401, {"error": str(e)})
        client_id = body.get("clientId") or None
        if client_id and scope["role"] == "partner":
            try:
                njdata.get_client(scope, client_id)
            except njdata.AccessDenied as e:
                return self.send_json(403, {"error": str(e)})
        if question_too_long(body.get("messages")):
            return self.send_json(413, too_long_reply())
        raw = body.get("messages")
        if scope["role"] == "partner":
            # The earlier turns come from the saved chat of this partner about this client, never
            # from the browser: what was said about one client can't reach the AI for another.
            try:
                earlier = chat_store().context(*chat_owner(scope, client_id), body.get("chatId"))
            except Exception as e:  # noqa: BLE001 - database trouble: answer the question without them
                self.log_message("chats error: %r", e)
                earlier = []
            raw = earlier + [m for m in raw or [] if isinstance(m, dict) and m.get("role") == "user"][-1:]
        history = chat_history(raw)
        question = next((m["content"] for m in reversed(history) if m["role"] == "user"), "")
        if not question:
            return self.send_json(400, {"error": "no question"})
        lang = question_lang(body.get("lang", "en"), question)
        execute = lambda name, args: njdata.run_tool(scope, name, args)  # noqa: E731
        who = "Partner copilot" if scope["role"] == "partner" else "E-Wealth chat"
        log = chatlog.ChatLog(who, question, client=("open client " + client_id) if client_id else ("whole book" if scope["role"] == "partner" else "own account"),
                              language=lang, history=f"{len(history) - 1} earlier messages")

        def no_answer(why, status=503):
            # No built-in answer: the browser says the AI server is not responding.
            log.finish(error=f"{why}; no answer sent (the chat shows 'AI server not responding')")
            return self.send_json(status, AI_DOWN)

        if not BASE_URL:
            return no_answer("No model configured. Set XRAY_LLM_BASE_URL in .env.")
        role_file = ROOT / ("partner/agent/partner.md" if scope["role"] == "partner" else "client/agent/client.md")
        role_text = role_file.read_text(encoding="utf-8") if role_file.exists() else ""
        if scope["role"] == "ewealth":
            # Same layout as the General chat: static core + role file first, then the
            # date and the blocks for this question (their own holdings' asset types).
            kinds = sorted({h.get("kind") or "mf" for h in njdata.get_client(scope, None).get("holdings", [])})
            active = agentprompt.topics([m["content"] for m in history if m["role"] == "user"],
                                        "portfolio" if is_personal(question) else "general", kinds, lang)
            system = njdata.system_prompt(scope, client_id, chat_core(), role_text, lang_note(lang, chat=True),
                                          extra=today_note() + chat_extras(active))
        else:
            system = njdata.system_prompt(scope, client_id, GUARDRAILS, role_text, lang_note(lang, chat=True))
        system += market_context(question) + market_note(history)
        private = websearch.private_terms(scope=scope)
        web_text, web_tail, web_res = self.web_context(question, private)
        names = njdata.names_in(scope, question)
        # Last lines: the answer length, then the checklist of what this question asks for.
        log.add("Web search", self.web_note(question, "general", web_text, web_res))
        rank_info = []
        rank_text = markettools.context(question, rank_info, india=market_of(question) == "India")
        if rank_info:
            log.add("Data given", "; ".join(rank_info))
        system += web_text + rank_text + markettools.TOOL_NOTE + njdata.length_note(question) + njdata.asked_note(question, names)
        budget = njdata.chat_budget(question, lang)
        think = think_for(question)
        check = lambda reply: njdata.missing(question, reply, lang, names)  # noqa: E731
        messages = [{"role": "system", "content": system}, *history]
        tools = njdata.tools_for(scope) + markettools.TOOLS
        if scope["role"] == "ewealth":  # the investor's own id is filled in by the server
            inner = execute
            execute = lambda name, args: inner(name, {**args, "client_id": None})  # noqa: E731
        book_execute = execute
        execute = lambda name, args: (markettools.run(name, args) if name in markettools.NAMES else book_execute(name, args))  # noqa: E731
        web_names = {t["function"]["name"] for t in websearch.TOOLS}
        web_execute = self.web_tools(question, private)
        if websearch.configured():
            tools = tools + websearch.TOOLS
            nj_execute = execute
            execute = lambda name, args: (web_execute if name in web_names else nj_execute)(name, args)  # noqa: E731

        logged = execute
        execute = lambda name, args: (lambda out: (log.tool(name, args, out), out)[1])(logged(name, args))  # noqa: E731
        log.add("Model", f"{MODEL_DESC} · tools offered: {len(tools)} · thinking {'on' if think else 'off'} · budget {budget} tokens")

        def ground():
            # The NJ lookups this question needs, for a model that answers without any.
            plan = njdata.route(scope, question, client_id, history)
            if plan:
                return plan["calls"]
            if question_lang("en", question) != "en":
                # The router reads English and Hinglish only; for a Hindi or Gujarati question give the
                # model the client's basics rather than nothing (it made up an answer in the retest).
                if scope["role"] == "ewealth" or client_id:
                    who = {} if scope["role"] == "ewealth" else {"client_id": client_id}
                    return [("get_client_profile", dict(who)), ("get_asset_allocation", dict(who)), ("get_holdings", dict(who))]
                return [("book_overview", {})]
            return []

        def tidy(n, a):
            if n in web_names or n in markettools.NAMES:
                return n, (a if isinstance(a, dict) else (json.loads(a) if isinstance(a, str) and a.strip().startswith("{") else {}))
            return njdata.tidy_call(scope, n, a, client_id)
        try:
            def work(up, emit):
                try:
                    emit("done", ("live-tools",) + llm_with_tools(messages, tools, execute, up=up, max_tokens=budget,
                                                                 tidy=tidy, think=think, check=check, ground=ground))
                except ToolsUnsupported:
                    log.add("Note", "the model endpoint has no function calling: data looked up by the server and put in the prompt")
                    # Endpoint without function calling: look the data up ourselves and give it to the model as context.
                    plan = njdata.route(scope, question, client_id, history) or {"calls": (
                        [("book_overview", {})] if scope["role"] == "partner" and not client_id else
                        [(n, {"client_id": client_id}) for n in ("get_client_profile", "get_asset_allocation", "get_alerts", "get_xray", "get_sips")])}
                    facts = {n: execute(n, a) for n, a in plan["calls"]}
                    ctx = [{"role": "system", "content": system + "\nTool results (the only facts you may use):\n" + json.dumps(facts, ensure_ascii=False)}, *history]
                    body = {"messages": ctx, "max_tokens": budget + (THINK_EXTRA if think else 0), "_think": think}
                    text = visible(message_text(llm_raw(body, up))) or visible(message_text(llm_raw(
                        {**body, "messages": ctx + [{"role": "user", "content": answertext.PLAIN}], "_think": False, "max_tokens": budget}, up)))
                    miss = check(text) if text else []
                    if miss and not up.cancelled:  # self-check: one rewrite of an answer that skipped part of the question
                        fixed = visible(message_text(llm_raw({**body, "messages": ctx + [{"role": "assistant", "content": text},
                                                                              {"role": "user", "content": njdata.repair_note(miss)}]}, up)))
                        if fixed and len(check(fixed)) < len(miss):
                            text = fixed
                    emit("done", ("live-context", text,
                                  [{"name": n, "args": a} for n, a in plan["calls"]]))
            for kind, value in self.model_events(work, log):
                if kind == "done":
                    mode, reply, trace = value
                    reply = clean_reply(reply, md=True)
                    if not reply:
                        return no_answer("the model gave no answer text", 502)
                    if not web_tail and web_execute.found:
                        web_tail = websearch.sources_line(web_execute.found[-1])
                    reply += web_tail
                    log.finish(reply, source=chatlog.source_line(MODEL_DESC, trace, bool(web_res), ("calc" if "CALCULATION FOR THIS QUESTION" in rank_text else True) if rank_text else False, nj=mode == "live-context"))
                    return self.send_json(200, {"reply": reply, "mode": mode, "tools": trace, "model": LABEL, "web": bool(web_tail)})
        except Cancelled:
            log.finish(error="the visitor pressed Stop or left; model call cancelled")
            return
        except Exception as e:  # model unreachable: no built-in answer
            return no_answer(f"model call failed: {e!r}", 502)

    def answers(self, path):
        """False (and a 404 is sent) for an API this app does not have."""
        if not path.startswith("/api/") or any(path == p or path.startswith(p + "/") for p in COMMON_APIS + APPS[self.app]["apis"]):
            return True
        self.send_json(404, {"error": "not found"})
        return False

    def do_GET(self):
        if not self.answers(self.path.split("?")[0]):
            return
        if self.path.split("?")[0] == "/api/health":
            return self.send_json(200, {"ai": bool(BASE_URL), "model": LABEL if BASE_URL else None,
                                        "app": self.app, "agent": AGENT_FILE.name, "web": websearch.configured()})
        path = self.path.split("?")[0]
        if path == "/api/voice":
            return self.send_json(200, voice.config())
        if self.account_api("GET", path):
            return
        if self.nj_chats("GET", path):
            return
        if path.startswith("/api/nj/"):
            return self.nj_get(path)
        if path == "/api/funds/top":
            qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
            try:
                period = int(qs.get("period", ["3"])[0])
                n = int(qs.get("n", ["10"])[0])
            except ValueError:
                period, n = 3, 10
            cat = (qs.get("category", [""])[0] or "").strip() or None
            year = qs.get("year", [""])[0]
            year = int(year) if year.isdigit() else None
            return self.send_json(200, marketdata.top(period, n, cat, year=year, fy=qs.get("fy", [""])[0] in ("1", "true"),
                                                      order="worst" if qs.get("order", [""])[0] == "worst" else "best"))
        if path == "/api/funds/search":
            q = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get("q", [""])[0].strip()
            if len(q) < 3:
                return self.send_json(200, {"results": []})
            try:
                return self.send_json(200, {"results": marketdata.search(q)})
            except Exception as e:
                self.log_message("fund data error: %r", e)
                return self.send_json(502, {"error": "Fund data is not available right now."})
        if path.startswith("/api/funds/") and path.rsplit("/", 1)[1].isdigit():
            try:
                return self.send_json(200, marketdata.scheme(int(path.rsplit("/", 1)[1])))
            except Exception as e:
                self.log_message("fund data error: %r", e)
                return self.send_json(502, {"error": "Fund data is not available right now."})
        if path in ("/", "/index.html"):
            page = flavor_html(page_html(self.app), FLAVOR, self.app == "general" and mfcentral.configured())
            page = share_tags(page, self.headers.get("Host", ""), self.headers.get("X-Forwarded-Proto", "").lower() == "https")
            self._page = page
            return self.send_text(page, "text/html")
        if path == "/js/flavor.js":
            return self.send_text(flavor_js(FLAVOR), "text/javascript")
        # Demo material stays out of the real-user site.
        f = webguard.public_file(self.path, ("screenshots", "samples") if FLAVOR == "user" else (), (ROOT / self.app, SHARED))
        if f is None:
            return self.send_error(404)
        raw, zipped, tag = webguard.packed(f)
        self.send_bytes(raw, webguard.PUBLIC_TYPES[f.suffix.lower()], zipped, tag)

    def do_HEAD(self):
        self.do_GET()  # send_bytes and send_json leave the body out

    def send_text(self, text, ctype):
        raw = text.encode("utf-8")
        self.send_bytes(raw, ctype + "; charset=utf-8", gzip.compress(raw, 6), webguard.etag(raw))

    def send_bytes(self, raw, ctype, zipped, tag):
        """A page or file: gzip when the browser takes it, 304 when it already has it."""
        if tag in (self.headers.get("If-None-Match") or ""):
            self.send_response(304)
            self.send_header("ETag", tag)
            self.send_header("Vary", "Accept-Encoding")
            return self.end_headers()
        use_zip = zipped is not None and "gzip" in (self.headers.get("Accept-Encoding") or "")
        body = zipped if use_zip else raw
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("ETag", tag)
        self.send_header("Vary", "Accept-Encoding")
        if use_zip:
            self.send_header("Content-Encoding", "gzip")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def voice_post(self, path):
        """Voice bot (voice.py): speech to text and text to speech on NJ's own
        speech servers. The answer itself still comes from /api/chat or
        /api/nj/ask, like a typed question."""
        qs = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query)
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            return self.send_json(400, {"error": "bad request"})
        if not 0 <= length <= voice.MAX_AUDIO:
            return self.send_json(413, {"error": "Recording too long."})
        raw = self.rfile.read(length) if length else b""
        try:
            if path == "/api/voice/stt":
                t0 = time.time()
                text, spoken = voice.transcribe(raw, self.headers.get("Content-Type", ""), qs.get("lang", ["en"])[0])
                if chatlog.ON:
                    sys.stderr.write(f"[voice] heard ({time.time() - t0:.1f} s, {len(raw) // 1024} KB, language {spoken}): "
                                     f"{chatlog.short(text, 120)}\n")
                return self.send_json(200, {"text": text, "lang": spoken})
            body = json.loads(raw or b"{}")
            audio, ctype = voice.synthesize((body or {}).get("text", ""), (body or {}).get("lang", "en"))
        except voice.VoiceError as e:
            sys.stderr.write(f"[voice] {e}\n")
            return self.send_json(e.status, {"error": str(e)})
        except ValueError:
            return self.send_json(400, {"error": "bad json"})
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(audio)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(audio)

    def do_POST(self):
        path = self.path.split("?")[0]
        if not self.answers(path):
            return
        if path in ("/api/voice/stt", "/api/voice/tts"):
            return None if self.limited("ai") else self.voice_post(path)
        try:
            body = self.read_json()
        except OverflowError:
            return self.send_json(413, {"error": "Request too large."})
        except Exception:
            return self.send_json(400, {"error": "bad json"})
        if not isinstance(body, dict):
            body = {}
        if path in ("/api/v1/auth/otp", "/api/v1/auth/verify", "/api/mfc/start", "/api/mfc/verify") and self.limited("otp"):
            return
        if path in ("/api/chat", "/api/xray", "/api/doccheck", "/api/nj/ask") and self.limited("ai"):
            return
        if self.account_api("POST", path, body) or self.nj_chats("POST", path, body):
            return

        if path in ("/api/mfc/start", "/api/mfc/verify"):
            return self.mfc_api(path, body)

        if path == "/api/lead":
            if self.limited("lead"):
                return
            lead = webguard.clean_lead(body)
            if lead is None:
                return self.send_json(400, {"error": "Enter your name and a valid 10-digit mobile number"})
            lead["received_at"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
            try:
                with _leads_lock, LEADS_FILE.open("a", encoding="utf-8") as f:
                    f.write(json.dumps(lead, ensure_ascii=False) + "\n")
            except OSError as e:
                self.log_message("lead not saved: %r", e)
                return self.send_json(500, {"error": "Could not save the request"})
            return self.send_json(200, {"ok": True})

        if path == "/api/market":
            if os.environ.get("XRAY_LIVE_DATA", "1") == "0":
                return self.send_json(503, {"error": "live data disabled"})
            funds = [f for f in body.get("funds", []) if isinstance(f, dict) and f.get("id")][:40]
            return self.send_json(200, marketdata.market(funds, body.get("benchmark")))

        if path == "/api/growth":
            if os.environ.get("XRAY_LIVE_DATA", "1") == "0":
                return self.send_json(503, {"error": "live data disabled"})
            funds = [f for f in body.get("funds", []) if isinstance(f, dict) and f.get("id")][:40]
            return self.send_json(200, marketdata.growth(funds))

        if path == "/api/nj/ask":
            return self.nj_ask(body)

        if path == "/api/chatlog":
            # A chat message the browser handled itself (no AI model connected,
            # so no answer): logged here so the terminal shows every message.
            chat = {"general": "General chat", "ewealth": "E-Wealth chat", "partner": "Partner copilot"}.get(str(body.get("chat")), "Chat")
            log = chatlog.ChatLog(chat, str(body.get("question") or "")[:500], browser=True)
            if body.get("why"):
                log.add("Why", str(body["why"])[:200])
            log.finish(str(body.get("answer") or "")[:4000], source="IN THE BROWSER: " + str(body.get("source") or "no answer")[:200])
            return self.send_json(200, {"ok": True})

        if path == "/api/chat" and question_too_long(body.get("messages")):
            return self.send_json(413, too_long_reply())

        if not BASE_URL:
            if path == "/api/chat":
                q = next((str(m.get("content") or "") for m in reversed(body.get("messages") or []) if isinstance(m, dict) and m.get("role") == "user"), "")
                chatlog.ChatLog("General chat", q).finish(error="no model configured (XRAY_LLM_BASE_URL is empty in web/.env); "
                                                          "the chat shows 'AI server not responding'")
            return self.send_json(503, AI_DOWN)

        analysis = compact(body.get("analysis"))
        try:
            if path == "/api/xray":
                text = self.ask_model([
                    {"role": "system", "content": agent_prompt()},
                    {"role": "user", "content": "Portfolio analysis from the scan rules engine:\n"
                        + json.dumps(analysis, ensure_ascii=False) + "\n\n" + XRAY_FORMAT + lang_note(body.get("lang", "en"))},
                ], json_mode=True, max_tokens=1600 if body.get("lang") in LANGS else 900)
                return self.send_json(200, {"ai": normalise_xray(parse_json(text)), "model": LABEL})

            if path == "/api/doccheck":
                docs = [{k: d.get(k) for k in ("name", "kind", "found", "missing")}
                        for d in body.get("docs", []) if isinstance(d, dict)][:20]
                text = self.ask_model([
                    {"role": "system", "content": agent_prompt()},
                    {"role": "user", "content": DOC_FORMAT + "\n\nRejected documents:\n"
                        + json.dumps(docs, ensure_ascii=False) + lang_note(body.get("lang", "en"), chat=True)},
                ], json_mode=True, max_tokens=700)
                return self.send_json(200, {"ai": normalise_doc(parse_json(text)), "model": LABEL})

            if path == "/api/chat":
                history = chat_history(body.get("messages"))
                scope = question_scope(history, analysis)
                if scope == "portfolio":
                    context = "\nThe investor's scan analysis:\n" + json.dumps(analysis, ensure_ascii=False)
                elif analysis:
                    # General question: the portfolio is deliberately left out so it cannot leak into the answer.
                    context = ""
                else:
                    last = next((str(m.get("content") or "") for m in reversed(history) if m.get("role") == "user"), "")
                    context = ("\nThe visitor has not run a scan yet, so you have no portfolio data. Answer general investing questions simply."
                               + (" They asked about their own portfolio: explain the idea in general, then invite them to run the free scan "
                                  f"(upload a CAS statement{', connect MF Central,' if FLAVOR == 'nj' and self.app == 'general' else ''} or type their holdings); it takes about 30 seconds."
                                  if is_personal(last) else ""))
                # Live web data for a GENERAL market question (IPOs, stocks, rates, news).
                # Never for a PORTFOLIO question; only the question itself is searched.
                last_q = next((str(m.get("content") or "") for m in reversed(history) if m.get("role") == "user"), "")
                lang = question_lang(body.get("lang", "en"), last_q)
                log = chatlog.ChatLog("General chat", last_q, scan=("yes" if analysis else "no"), language=lang,
                                      history=f"{len(history) - 1} earlier messages", type=scope.upper())
                web_text, web_tail, web_res = ("", "", None) if scope == "portfolio" else \
                    self.web_context(last_q, websearch.private_terms(body.get("analysis")))
                log.add("Web search", self.web_note(last_q, scope, web_text, web_res))
                active = agentprompt.topics([str(m.get("content") or "") for m in history if m.get("role") == "user"], scope,
                                            agentprompt.holding_kinds(analysis) if scope == "portfolio" else (), lang,
                                            bool(isinstance(analysis, dict) and analysis.get("family")))
                # Static core first (same on every message, reused by prefix caching),
                # then what changes: date, live market data, this question's guidance, data.
                # Every question goes to the model. The AMFI ranking this question asks
                # for (if any) and live web results are given as data, and the model can
                # call rank_funds / fund_returns / web_search itself (TOOL_NOTE).
                rank_info = []
                rank_text = markettools.context(last_q, rank_info, india=market_of(last_q) == "India") \
                    if scope != "portfolio" or markettools.parse_rank(last_q) else ""
                log.add("Data given", "; ".join(filter(None, [
                    "the investor's scan (portfolio question)" if scope == "portfolio" else ("scan left out (general question)" if analysis else ""),
                    *rank_info, "live web results" if web_res else ""])) or "none beyond the standing top-10 lists")
                messages = [
                    {"role": "system", "content": chat_core() + today_note() + market_context(last_q)
                        + chat_extras(active) + context + SCOPE_NOTE[scope] + (SCAN_NOTE if analysis and scope != "portfolio" else "")
                        + market_note(history) + web_text + rank_text + markettools.TOOL_NOTE
                        + njdata.CHAT_FORMAT + lang_note(lang, chat=True) + njdata.length_note(last_q) + njdata.asked_note(last_q)},
                    *tag_last_user(history, scope),
                ]
                # Answer length follows the question (njdata.depth); Hindi and Gujarati get double.
                budget = njdata.chat_budget(last_q, lang)
                think = think_for(last_q)
                tools, execute = self.chat_tools(last_q, scope, body.get("analysis"), log)
                check = lambda reply: njdata.missing(last_q, reply, lang)  # noqa: E731
                log.add("Model", f"{MODEL_DESC} · tools offered: {', '.join(t['function']['name'] for t in tools)} · "
                                 f"thinking {'on' if think else 'off'} · budget {budget} tokens")
                return self.tool_chat(messages, tools, execute, budget, think, check, web_tail, bool(body.get("stream")), log,
                                      web_pre=bool(web_res), rank_ctx=("calc" if "CALCULATION FOR THIS QUESTION" in rank_text else True) if rank_text else False)
        except Cancelled:
            self.log_message("%s: the visitor left, model call cancelled", path)
            return
        except Exception as e:  # network error, bad JSON from the model, ...
            self.log_message("AI error: %r", e)
            return self.send_json(502, AI_DOWN)

        return self.send_json(404, {"error": "not found"})

    def do_DELETE(self):
        path = self.path.split("?")[0]
        if not self.answers(path):
            return
        if not (self.account_api("DELETE", path) or self.nj_chats("DELETE", path)):
            self.send_json(404, {"error": "not found"})


_store, _store_lock = None, threading.Lock()


def account_store():
    """The login + saved-scans database, opened on first use."""
    global _store
    with _store_lock:
        if _store is None:
            _store = accounts.Store()
        return _store


_chats = None


def chat_store():
    """The saved chats, in the same database file."""
    global _chats
    with _store_lock:
        if _chats is None:
            _chats = chatstore.ChatStore(accounts.Store.default_path())
        return _chats


def chat_owner(scope, client_id):
    """(owner, client) of a chat in the Client and Partner apps. AccessDenied for a client who is not the partner's."""
    if scope["role"] != "partner":
        return f"client:{scope['client']}", ""
    return f"partner:{scope['partner']}", njdata.get_client(scope, client_id)["id"] if client_id else ""


def main(apps):
    """Serve these apps, each on its own port, until Ctrl+C."""
    global FLAVOR
    one = apps[0] if len(apps) == 1 else None
    ports = " / ".join(str(8080 + APPS[a]["port"]) for a in apps)
    ap = argparse.ArgumentParser(description="NJ WealthGenix: " + (APPS[one]["title"] if one else "all three apps"))
    ap.add_argument("--flavor", choices=FLAVORS, help="nj = NJ presentation (default), user = real users")
    ap.add_argument("--port", type=int, help=f"port (default: {ports})" + ("" if one else "; the next two apps use the next two ports"))
    args = ap.parse_args()
    FLAVOR = args.flavor or FLAVOR
    if FLAVOR not in FLAVORS:
        sys.exit(f"XRAY_FLAVOR must be one of {', '.join(FLAVORS)}, got {FLAVOR!r}")
    # A port given for this one process is used as it is; otherwise the apps count on from PORT.
    given = args.port or (int(_own_port) if _own_port and one else None)
    port_of = {a: given if given and one else (given or PORT) + APPS[a]["port"] for a in apps}
    host, servers = os.environ.get("XRAY_HOST", "0.0.0.0"), []
    for a in apps:
        try:
            servers.append(SiteServer((host, port_of[a]), type(a.title() + "Handler", (Handler,), {"app": a})))
        except OSError as e:
            sys.exit(f"Port {port_of[a]} for the {a} app can't be used ({e.strerror}). Stop what runs there, or choose another with --port.")
    if BASE_URL and MODEL.lower() in aiserver.AUTO:
        connect_ai()
    for a in apps:
        print(f"NJ WealthGenix {APPS[a]['title']}: http://localhost:{port_of[a]}")
    print(f"  flavor: {FLAVOR} ({'NJ presentation' if FLAVOR == 'nj' else 'real users'})")
    print(f"  model : {MODEL + ' @ ' + BASE_URL + ' (shown as ' + LABEL + ')' if BASE_URL else 'not configured (chats say the AI server is not responding; reports use the offline writer)'}")
    print(f"  agent : {AGENT_FILE}")
    if "general" in apps:
        print(f"  login : {account_store().describe()}; saved scans in {accounts.Store.default_path()}")
        print(f"  MF Central: {mfcentral.describe()}")
    print(f"  web   : {websearch.PROVIDER + ' search (only the question is sent)' if websearch.configured() else 'off (no live data for IPOs, stocks, news)'}")
    print(f"  voice : {voice.describe()}")
    print("  logs  : " + ("every chat message is printed below: question, data and tools used, SOURCE of the answer, answer"
                          + (" (whole answers)" if chatlog.FULL else " (first 300 chars; XRAY_CHAT_LOG=full for all, 0 for none)")
                          if chatlog.ON else "chat logs off (XRAY_CHAT_LOG=0)"), flush=True)
    if os.environ.get("XRAY_LIVE_DATA", "1") != "0":
        marketdata.warm_market()
    if os.environ.get("XRAY_TOP_WARM", "1") != "0":
        marketdata.warm_top()  # ranks every Indian scheme in the background for "top funds" questions
    for srv in servers[1:]:
        threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        servers[0].serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
