"""Optional live web search for general market questions.

The scan's own data covers Indian mutual funds (AMFI NAVs, see marketdata.py).
Questions about anything else that changes over time, such as "top 10 IPOs
with the highest return in 2026", "Sensex today" or "current FD rates", need
fresh public data. With a search backend configured, the server searches the
web, gives the model the results with their links, and the answer ends with
its sources. With none configured, the chat says it has no live data for that
instead of inventing names or numbers.

PRIVACY (the product promise is that portfolio data never leaves NJ):
  * The ONLY thing sent to the search provider is the visitor's own question,
    after `safe_query()` has checked it. Nothing from the portfolio, the scan,
    the NJ client book, the partner, the session or the model's own words.
  * No search at all for a question about the visitor's own money
    (PORTFOLIO questions), or one that names an investor, client, partner,
    firm, holding or id the server knows about, or contains a PAN, Aadhaar,
    phone number, e-mail, account number or folio.
  * When the model asks for a search (tool call), its query is ignored unless
    every word of it is already in the visitor's question (or is a plain word
    such as "India" or the year); otherwise the visitor's question is used.
  * fetch_page() only opens links that the search itself returned for this
    question, so the model cannot make the server call an internal address.
  * The request carries no cookies, no user id and a generic User-Agent.

Backends (XRAY_SEARCH_PROVIDER in .env):
  tavily   https://tavily.com                XRAY_SEARCH_API_KEY
  brave    https://brave.com/search/api      XRAY_SEARCH_API_KEY
  serper   https://serper.dev (Google)       XRAY_SEARCH_API_KEY
  searxng  self-hosted SearXNG, JSON on      XRAY_SEARCH_URL (no key, nothing leaves NJ but the query)
Unset = no web search.

Standard library only.
"""
import html
import json
import os
import re
import time
import urllib.parse
import urllib.request
from datetime import date

PROVIDER = os.environ.get("XRAY_SEARCH_PROVIDER", "").strip().lower()
API_KEY = os.environ.get("XRAY_SEARCH_API_KEY", "").strip()
SEARX_URL = os.environ.get("XRAY_SEARCH_URL", "").rstrip("/")
COUNTRY = os.environ.get("XRAY_SEARCH_COUNTRY", "in").strip().lower() or "in"
MAX_RESULTS = int(os.environ.get("XRAY_SEARCH_RESULTS", "5"))
TIMEOUT = float(os.environ.get("XRAY_SEARCH_TIMEOUT", "10"))
TTL = float(os.environ.get("XRAY_SEARCH_TTL", "1800"))
FETCH_PAGES = int(os.environ.get("XRAY_SEARCH_FETCH", "2"))  # top results whose page text is read too
UA = "Mozilla/5.0 (compatible; WealthGenix/1.0)"
PROVIDERS = ("tavily", "brave", "serper", "searxng")


def configured() -> bool:
    if PROVIDER == "searxng":
        return bool(SEARX_URL)
    return PROVIDER in PROVIDERS and bool(API_KEY)


def status() -> dict:
    return {"web": configured(), "provider": PROVIDER if configured() else None}


# ---------------------------------------------------------------------------
# Which questions need the web
# ---------------------------------------------------------------------------
LIVE_TOPIC = re.compile(
    r"\b(ipos?|nfos?|listings?|listed|stocks?|shares?|equities|sensex|nifty|bank ?nifty|indices|index|markets?|"
    r"gold|silver|crude|oil|rupee|dollar|usd|inr|forex|crypto|bitcoin|btc|ethereum|"
    r"rbi|repo|interest rates?|fd rates?|fixed deposit rates?|inflation|cpi|gdp|budget|tax slabs?|sebi|"
    r"bonds?|bond yields?|g-?secs?|gilts?|yields?|fixed[ -]?incomes?|fixed deposits?|fds?|term deposits?|deposits?|ncds?|debentures?|"
    r"t-?bills?|treasury bills?|government securities|govt securities|sovereign gold bonds?|sgbs?|ppf|nsc|scss|kvp|"
    r"post office|small savings|savings schemes?|senior citizens?|rbi floating rate|frsb|reits?|invits?|annuit(y|ies)|"
    r"dividends?|bonus|split|buyback|results?|earnings|quarterly|news|companies|company)\b"
    r"|आईपीओ|शेयर|सेंसेक्स|निफ्टी|सोना|बाजार|આઈપીઓ|શેર|સેન્સેક્સ|નિફ્ટી|સોનું|બજાર", re.I)
TIME_CUE = re.compile(
    r"\b(20[2-3]\d|today|todays|tonight|now|latest|current(ly)?|recent(ly)?|upcoming|live|so far|ytd|year to date|"
    r"this (week|month|year|quarter|fy)|last (week|month|year|quarter)|yesterday|tomorrow|news)\b"
    r"|आज|अभी|इस साल|नवीनतम|આજે|હમણાં|આ વર્ષે", re.I)
RANK_CUE = re.compile(r"\b(top|best|highest|biggest|largest|worst|lowest|most|list|which|ranking|ranked|gainers?|losers?|suggest|recommend(ed)?|options?|good)\b"
                      r"|सबसे|टॉप|સૌથી|ટોપ", re.I)
PRICE_CUE = re.compile(r"\b(price|rates?|yields?|interest|coupon|level|value|trading|quote|worth|close|closing|gmp|subscription|subscribed|allotment)\b"
                       r"|भाव|कीमत|ભાવ|કિંમત", re.I)
MF_WORDS = re.compile(r"\b(mutual funds?|funds?|schemes?|sips?|navs?|amc|elss|etf)\b|फंड|ફંડ", re.I)
NOT_MF = re.compile(r"\b(ipos?|stocks?|shares?|gold price|sensex|nifty 50 level|news|bonds?|fds?|fixed deposits?|ncds?|debentures?|"
                    r"t-?bills?|ppf|nsc|scss|kvp|post office|small savings|savings schemes?|senior citizens?|sgbs?|sovereign gold|reits?|invits?|interest rates?)\b(?!\s+(mutual\s+)?funds?\b)|आईपीओ|શેર|આઈપીઓ", re.I)  # "bond funds" stay on AMFI


# Fund size: the AMFI NAV data ranks by return only and has no AUM, so
# "largest funds by AUM" needs the web (mirrors AUM in js/ai.js).
AUM = re.compile(r"\b(aum|aaum|assets? under management|fund size|corpus size|size of (the )?(fund|scheme)s?|"
                 r"(largest|biggest) (\w+ ){0,3}(mutual )?(funds?|schemes?|amcs?|fund houses?)|"
                 r"(funds?|schemes?|amcs?) (with|by) (the )?(largest|biggest|highest|most) (aum|assets|size|corpus))\b"
                 r"|एयूएम|સૌથી મોટા|सबसे बड़े", re.I)


def is_aum(question: str) -> bool:
    """A question about fund sizes (AUM), not returns."""
    return bool(AUM.search(question or ""))


def needs_web(question: str) -> bool:
    """True for a general question about something that changes over time and
    is not covered by the AMFI fund data (IPOs, stocks, indices, rates, news,
    fund sizes / AUM)."""
    q = question or ""
    if is_aum(q) and RANK_CUE.search(q):
        return True  # "top 10 funds by AUM"; "what is AUM?" is a concept question
    if not LIVE_TOPIC.search(q):
        return False
    if MF_WORDS.search(q) and not NOT_MF.search(q):
        return False  # fund rankings and returns come from AMFI (marketdata.py)
    return bool(TIME_CUE.search(q) or RANK_CUE.search(q) or PRICE_CUE.search(q))


# ---------------------------------------------------------------------------
# Privacy guard
# ---------------------------------------------------------------------------
PII = [
    re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b", re.I),                       # PAN
    re.compile(r"\b[A-Z]X{4,}\d{2,4}[A-Z]?\b", re.I),                  # masked PAN
    re.compile(r"\b\d{4}\s?\d{4}\s?\d{4}\b"),                          # Aadhaar
    re.compile(r"(\+?91[\s-]?)?\b[6-9]\d{9}\b"),                       # Indian mobile
    re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"),                           # e-mail
    re.compile(r"\b\d{9,18}\b"),                                       # account / folio numbers
    re.compile(r"\bfolio\b|\bARN-?\d+|\bEUIN\b|\bE\d{6}\b|\b[CP]\d{4}(-H\d+)?\b|\bdemo-(partner|ewealth)-\w+", re.I),
]
PLAIN = set("""aum assets under management size fund funds scheme schemes mutual a an the of in on for to and or is are was were be by with from at as vs versus what which who how
why when where list top best highest lowest biggest largest worst most give show tell me find get latest current today
now this last year month week quarter so far ytd india indian nse bse ipo ipos stock stocks share shares price prices
return returns gain gains listing performance performing market markets rate rates news data 2024 2025 2026 2027 10 5
20 3 mainboard sme""".split())
_WORD = re.compile(r"[\wऀ-૿]+", re.U)


def _words(text):
    return [w.lower() for w in _WORD.findall(text or "")]


def private_terms(analysis=None, scope=None) -> list:
    """Names and ids the server holds that must never reach a search engine:
    the investor and their holdings from the scan; for an NJ session every
    partner, client, firm and holding in the NJ book."""
    terms = set()

    def add(name, parts=False):
        n = " ".join(_words(str(name or "")))
        if len(n) >= 3:
            terms.add(n)
        if parts:
            terms.update(w for w in n.split() if len(w) >= 4)

    a = analysis or {}
    inv = a.get("investor") or {}
    add(inv.get("name"), parts=True)
    for h in a.get("holdings") or []:
        add(h.get("name"))
    for m in a.get("members") or []:
        add(m.get("name") if isinstance(m, dict) else m, parts=True)
    if scope is not None:
        import njdata  # local import: websearch has no hard dependency on the NJ mock
        book = njdata.book()
        for p in book.get("partners", []):
            add(p.get("name"), parts=True)
            add(p.get("firm"))
        for c in book.get("clients", []):
            add((c.get("profile") or {}).get("name"), parts=True)
            for h in c.get("holdings") or []:
                add(h.get("name"))
    return sorted(terms)


def safe_query(question: str, private=()) -> str | None:
    """The visitor's question, ready to send, or None if it must not be sent."""
    q = re.sub(r"\s+", " ", str(question or "")).strip()
    if not q or len(q) > 300:
        return None
    if any(p.search(q) for p in PII):
        return None
    flat = " " + " ".join(_words(q)) + " "
    if any(f" {t} " in flat for t in private):
        return None
    return q


def model_query(model_q: str, question: str, private=()) -> str | None:
    """A search the model asked for: allowed only if it adds nothing beyond the
    visitor's own words and plain search words; otherwise use the question."""
    base = safe_query(question, private)
    if base is None:
        return None
    asked = _words(model_q)
    own = set(_words(question))
    if asked and all(w in own or w in PLAIN for w in asked) and safe_query(model_q, private):
        return re.sub(r"\s+", " ", model_q).strip()
    return base


def india_bias(query: str, market: str = "India") -> str:
    """Adds "India" (unless another market was named) and today's year when the
    question says "this/current year" or "now", so the engine finds fresh pages."""
    if market == "India" and not re.search(r"\bindia|nse|bse|sensex|nifty|भारत|ભારત", query, re.I):
        query += " India"
    year = str(date.today().year)
    if year not in query and re.search(r"\b(this|current|present) (year|fy)\b|\b(now|right now|currently|today|latest)\b|इस साल|આ વર્ષે", query, re.I):
        query += " " + year
    return query


# ---------------------------------------------------------------------------
# Backends
# ---------------------------------------------------------------------------
_cache = {}


def _http(url, data=None, headers=None):
    h = {"User-Agent": UA, "Accept": "application/json"}
    h.update(headers or {})
    body = json.dumps(data).encode() if data is not None else None
    if body is not None:
        h["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=body, headers=h, method="POST" if body is not None else "GET")
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return json.loads(r.read())


def _row(title, url, snippet, published=None):
    return {"title": html.unescape(re.sub(r"<[^>]+>", "", str(title or ""))).strip()[:160],
            "url": str(url or ""), "snippet": html.unescape(re.sub(r"<[^>]+>", "", str(snippet or ""))).strip()[:600],
            "published": published}


def _tavily(q):
    d = _http("https://api.tavily.com/search", {"api_key": API_KEY, "query": q, "max_results": MAX_RESULTS,
                                                "search_depth": "basic", "include_answer": False})
    return [_row(r.get("title"), r.get("url"), r.get("content"), r.get("published_date")) for r in d.get("results", [])]


def _brave(q):
    url = "https://api.search.brave.com/res/v1/web/search?" + urllib.parse.urlencode(
        {"q": q, "count": MAX_RESULTS, "country": COUNTRY, "safesearch": "moderate"})
    d = _http(url, headers={"X-Subscription-Token": API_KEY})
    return [_row(r.get("title"), r.get("url"), " ".join([r.get("description") or ""] + (r.get("extra_snippets") or [])[:2]), r.get("page_age"))
            for r in (d.get("web") or {}).get("results", [])]


def _serper(q):
    d = _http("https://google.serper.dev/search", {"q": q, "gl": COUNTRY, "num": MAX_RESULTS}, headers={"X-API-KEY": API_KEY})
    return [_row(r.get("title"), r.get("link"), r.get("snippet"), r.get("date")) for r in d.get("organic", [])]


def _searxng(q):
    url = SEARX_URL + "/search?" + urllib.parse.urlencode({"q": q, "format": "json", "language": f"en-{COUNTRY.upper()}"})
    d = _http(url)
    return [_row(r.get("title"), r.get("url"), r.get("content"), r.get("publishedDate")) for r in d.get("results", [])]


BACKENDS = {"tavily": _tavily, "brave": _brave, "serper": _serper, "searxng": _searxng}


def search(query: str) -> dict:
    """Search the web for an already-checked query. Never raises."""
    if not configured():
        return {"ok": False, "error": "no web search configured", "results": []}
    hit = _cache.get(query)
    if hit and time.time() - hit[0] < TTL:
        return hit[1]
    try:
        rows = [r for r in BACKENDS[PROVIDER](query) if r["url"].startswith(("http://", "https://"))][:MAX_RESULTS]
        out = {"ok": True, "query": query, "searched": date.today().isoformat(), "provider": PROVIDER, "results": rows}
    except Exception as e:  # noqa: BLE001 - search is best effort
        return {"ok": False, "error": f"web search failed: {e}", "results": []}
    _cache[query] = (time.time(), out)
    while len(_cache) > 500:  # oldest first, so a busy server stays small
        _cache.pop(next(iter(_cache)), None)
    return out


def page_text(raw: bytes, limit: int = 3500) -> str:
    """Readable text of an HTML page, tables kept as rows."""
    s = raw.decode("utf-8", "replace")
    s = re.sub(r"(?is)<(script|style|noscript|svg|head|nav|footer|form)\b.*?</\1>", " ", s)
    s = re.sub(r"(?i)</(td|th)>", " | ", s)
    s = re.sub(r"(?i)<br\s*/?>|</(p|div|li|tr|h\d|table)>", "\n", s)
    s = html.unescape(re.sub(r"<[^>]+>", " ", s))
    lines = [re.sub(r"(\s*\|\s*)+", " | ", re.sub(r"\s+", " ", ln)).strip(" |") for ln in s.splitlines()]
    text = "\n".join(ln for ln in lines if len(ln) > 2)
    return text[:limit]


def fetch_page(url: str, allowed=(), limit: int = 3500) -> dict:
    """Text of a page that the search returned for this question (only those)."""
    if url not in set(allowed):
        return {"error": "Only links from the web_search results can be opened."}
    try:
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,*/*"})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            if "html" not in (r.headers.get("Content-Type") or "html") and "text" not in (r.headers.get("Content-Type") or ""):
                return {"error": "not a web page"}
            return {"url": url, "text": page_text(r.read(600_000), limit)}
    except Exception as e:  # noqa: BLE001
        return {"error": f"could not open the page: {e}"}


def gather(query: str) -> dict:
    """Search, then read the top pages, for the chat's prompt."""
    res = search(query)
    if res.get("ok"):
        for r in res["results"][:FETCH_PAGES]:
            if "page" not in r:
                r["page"] = fetch_page(r["url"], [r["url"]]).get("text", "")
    return res


# ---------------------------------------------------------------------------
# Prompt text and source lines
# ---------------------------------------------------------------------------
def prompt_block(res: dict) -> str:
    if not res.get("ok") or not res.get("results"):
        return NO_LIVE_DATA
    parts = [f"\nLIVE WEB RESULTS (searched {res['searched']} for: \"{res['query']}\"). These are the only source for names, "
             "dates and numbers in your answer about this. Use the figures exactly as written, say which source they come from "
             "(site name) and the as-of date when one is given. If the results do not answer the question, say so plainly "
             "and do not guess. Past returns of an IPO or stock are not a recommendation: add that an NJ partner can help decide.\n"]
    for i, r in enumerate(res["results"], 1):
        parts.append(f"[{i}] {r['title']} ({domain(r['url'])}{', ' + str(r['published'])[:10] if r.get('published') else ''})\n{r['snippet']}")
        if r.get("page"):
            parts.append(f"Page text:\n{r['page']}")
    return "\n".join(parts)


NO_LIVE_DATA = ("\nNO LIVE DATA: this question needs current market data (IPOs, stocks, indices, prices, rates or news) and "
                "WealthGenix has no live data source for it. Say so in the first sentence. Do NOT name any company, IPO, stock, "
                "price, return or ranking, and do not give figures from memory: they would be out of date or wrong. Then say where "
                "to check (NSE and BSE websites for IPOs and prices, RBI for rates, SEBI for rules) and give one line of general guidance. "
                "Mutual fund rankings are available: the user can ask for top mutual funds.")
NO_LIVE_AUM = ("\nNO LIVE AUM DATA: this question asks for fund sizes (AUM) and WealthGenix has no live AUM source. Say so in the "
               "first sentence. Do NOT list schemes or fund houses as the largest, and give no AUM figures from memory: they "
               "change every month. Then, as a short '- ' list, say where to check: AMFI's monthly AUM data (amfiindia.com), "
               "each scheme's latest factsheet, and that the user can ask here for the top funds by 1, 3 or 5-year return. "
               "End with: contact an NJ advisor for free to compare any scheme's size, cost and returns.")


def domain(url: str) -> str:
    host = urllib.parse.urlparse(url).netloc.lower()
    return host[4:] if host.startswith("www.") else host


def sources_line(res: dict, n: int = 3) -> str:
    rows = (res or {}).get("results") or []
    if not res.get("ok") or not rows:
        return ""
    return "\n\nSources (web, " + res["searched"] + "): " + " ; ".join(r["url"] for r in rows[:n])


TOOLS = [
    {"type": "function", "function": {
        "name": "web_search",
        "description": "Search the public web for current market facts that WealthGenix data does not have: IPOs, stock prices, "
                       "indices, gold, interest rates, news. Use the user's own question as the query. Never put any client, "
                       "partner, holding or portfolio detail in the query. Not for mutual fund rankings.",
        "parameters": {"type": "object", "properties": {"query": {"type": "string", "description": "The user's question"}},
                       "required": ["query"]}}},
    {"type": "function", "function": {
        "name": "fetch_page",
        "description": "Read the text of one page returned by web_search (for full tables such as IPO lists).",
        "parameters": {"type": "object", "properties": {"url": {"type": "string"}}, "required": ["url"]}}},
]
