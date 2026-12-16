"""
NJ WealthGenix: MOCK "NJ data API" and the grounded AI for the E-Wealth
client and Partner roles.

Everything in mock/nj-book.json is FICTIONAL demo data (see that file's _note).
In production these functions would call NJ's own back office (the systems
behind NJ E-Wealth and NJ Partner Desk) instead of reading a JSON file.

Three pieces:
  1. Access: resolve_session() turns a token into a scope. A partner sees
     only the clients mapped to them; an E-Wealth client sees only their own
     data. Every tool call is checked against that scope.
  2. Tools: small, typed lookups over the data (asset allocation, holdings,
     SIPs, ...). The model calls them (OpenAI-style function calling) and
     answers only from what they return, so it cannot invent numbers.
  3. Offline router: with no model configured, a rules-based router picks the
     same tools and writes the answer from their results, so the demo works
     without a model and the answers are still grounded.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BOOK_FILE = ROOT / "mock" / "nj-book.json"
_cache = {"mtime": None, "data": None}


def book() -> dict:
    m = BOOK_FILE.stat().st_mtime
    if _cache["mtime"] != m:
        _cache["data"] = json.loads(BOOK_FILE.read_text(encoding="utf-8"))
        _cache["mtime"] = m
    return _cache["data"]


class AccessDenied(Exception):
    pass


# ---------------------------------------------------------------- formatting
def inr(n) -> str:
    """Indian rupee format: ₹12.3 L, ₹1.2 Cr, ₹45,000."""
    n = float(n or 0)
    a = abs(n)
    if a >= 1e7:
        s = f"₹{a / 1e7:.2f} Cr"
    elif a >= 1e5:
        s = f"₹{a / 1e5:.1f} L"
    else:
        s = "₹" + _group(int(round(a)))
    return ("-" if n < 0 else "") + s


def _group(n: int) -> str:
    s = str(n)
    if len(s) <= 3:
        return s
    head, tail = s[:-3], s[-3:]
    parts = []
    while len(head) > 2:
        parts.insert(0, head[-2:])
        head = head[:-2]
    if head:
        parts.insert(0, head)
    return ",".join(parts) + "," + tail


def pct(x) -> str:
    return f"{x:g}%"


# ---------------------------------------------------------------- access
def resolve_session(role: str, token: str) -> dict:
    """Mock login. Production: verify the SSO token NJ E-Wealth / Partner Desk
    hands to the embedded page (signed, short-lived, bound to one user)."""
    data = book()
    token = (token or "").strip()
    if role == "partner":
        p = next((p for p in data["partners"] if p["token"] == token), None)
        if not p:
            raise AccessDenied("Unknown partner session")
        return {"role": "partner", "partner": p["id"]}
    if role == "ewealth":
        c = next((c for c in data["clients"] if c.get("ewealthToken") and c["ewealthToken"] == token), None)
        if not c:
            raise AccessDenied("Unknown E-Wealth session")
        return {"role": "ewealth", "client": c["id"]}
    raise AccessDenied("Unknown role")


def _clients_in_scope(scope: dict) -> list:
    data = book()
    if scope["role"] == "partner":
        return [c for c in data["clients"] if c["partner"] == scope["partner"]]
    return [c for c in data["clients"] if c["id"] == scope["client"]]


def get_client(scope: dict, client_id: str | None) -> dict:
    if scope["role"] == "ewealth":
        client_id = scope["client"]  # an investor can only ever see their own data
    c = next((c for c in _clients_in_scope(scope) if c["id"] == client_id), None)
    if not c:
        raise AccessDenied(f"Client {client_id} is not in this {'book' if scope['role'] == 'partner' else 'account'}"
                           + (". Call list_clients to find the right client_id." if scope["role"] == "partner" else ""))
    return c


def partner_of(scope: dict) -> dict | None:
    pid = scope.get("partner") or (get_client(scope, None)["partner"] if scope["role"] == "ewealth" else None)
    p = next((p for p in book()["partners"] if p["id"] == pid), None)
    return {k: v for k, v in p.items() if k != "token"} if p else None


# ---------------------------------------------------------------- alerts
def alerts(c: dict) -> list:
    """Things a partner should look at, derived from the data (not the model)."""
    out, s, prof = [], c["summary"], c["profile"]
    eq = s["underlying"]["equity"]["share"]
    stopped = [x for x in c["sips"] if x["status"] == "stopped"]
    bounced = [t for t in c["transactions"] if t["status"] == "bounced"]
    if stopped or bounced:
        names = ", ".join(sorted({x["scheme"] for x in stopped} | {t["scheme"] for t in bounced}))
        out.append({"key": "sip_stopped", "severity": "high", "title": "SIP stopped or bounced",
                    "detail": f"{len(bounced)} bounced instalment(s); SIP affected: {names}."})
    limit = {"Conservative": 35, "Moderate": 70, "Moderately Aggressive": 85}.get(prof["riskProfile"])
    very_high = [h["name"] for h in c["holdings"] if h.get("risk") == "Very High"]
    if limit is not None and eq > limit:
        out.append({"key": "risk_mismatch", "severity": "high", "title": "Riskier than the risk profile",
                    "detail": f"{pct(eq)} in equity against a {prof['riskProfile']} profile (guide: up to {limit}%)."
                              + (f" Very High risk schemes: {', '.join(very_high)}." if prof["riskProfile"] == "Conservative" and very_high else "")})
    if s["underlying"]["cash"]["share"] >= 25:
        out.append({"key": "idle_cash", "severity": "medium", "title": "Large idle cash",
                    "detail": f"{inr(s['underlying']['cash']['value'])} ({pct(s['underlying']['cash']['share'])}) sits in overnight/liquid funds while the goal is {prof['goal']['years']} years away."})
    if s["outsideValue"] > 0:
        out.append({"key": "outside_assets", "severity": "medium", "title": "Money held outside NJ",
                    "detail": f"{inr(s['outsideValue'])} ({pct(round(100 - s['njShare'], 1))}) is held outside NJ (shared through a WealthGenix scan)."})
    g = c["xray"].get("goal") or {}
    if g.get("progress") is not None and g["progress"] < 85:
        out.append({"key": "goal_at_risk", "severity": "high" if g["progress"] < 70 else "medium", "title": "Goal at risk",
                    "detail": f"On track for {g['progress']}% of '{prof['goal']['name']}' ({inr(prof['goal']['amount'])} in {prof['goal']['years']} years); about {inr(g.get('extraSipNeeded', 0))}/month more SIP would close the gap."})
    cost = next((k for k in c["xray"]["checks"] if k["key"] == "cost"), None)
    if cost and cost["severity"] in ("high", "medium"):
        out.append({"key": "high_cost", "severity": cost["severity"], "title": "High fund costs", "detail": cost["fact"]})
    if c["xray"]["score"] < 70:
        out.append({"key": "low_score", "severity": "high", "title": "Low Wealth Health Score", "detail": f"Score {c['xray']['score']}/100 ({c['xray']['grade']})."})
    return out


def client_card(c: dict) -> dict:
    """The one-line view of a client used in the book list."""
    return {"id": c["id"], "name": c["profile"]["name"], "avatar": c["profile"]["avatar"], "city": c["profile"]["city"],
            "age": c["profile"]["age"], "relationship": c["relationship"], "riskProfile": c["profile"]["riskProfile"],
            "totalValue": c["summary"]["totalValue"], "njValue": c["summary"]["njValue"], "outsideValue": c["summary"]["outsideValue"],
            "sipMonthly": c["summary"]["sipMonthly"], "score": c["xray"]["score"], "grade": c["xray"]["grade"],
            "alerts": [a["key"] for a in alerts(c)]}


def public_client(c: dict) -> dict:
    """Full client record for the UI (tokens stripped)."""
    out = {k: v for k, v in c.items() if k not in ("ewealthToken",)}
    out["alerts"] = alerts(c)
    return out


# ---------------------------------------------------------------- tools
FILTERS = ["all", "attention", "sip_stopped", "outside_assets", "low_score", "goal_at_risk", "risk_mismatch", "idle_cash", "high_cost", "leads"]

TOOLS = [
    {"name": "book_overview", "partner_only": True,
     "description": "Totals for the partner's whole client book: number of clients and leads, AUM with NJ, money outside NJ, monthly SIP book, average Wealth Health Score and how many clients have each alert.",
     "parameters": {"type": "object", "properties": {}}},
    {"name": "list_clients", "partner_only": True,
     "description": "List the partner's clients with each one's portfolio value, Wealth Health Score, risk profile, SIP and alerts, optionally only those with one alert. Use for 'which clients have stopped SIPs', 'who has money outside NJ' or 'show every client's score'.",
     "parameters": {"type": "object", "properties": {
         "filter": {"type": "string", "enum": FILTERS, "description": "Alert to filter by; 'all' for everyone."},
         "sort": {"type": "string", "enum": ["value", "outside", "score", "sip"], "description": "Sort order (largest first; score = lowest first)."},
         "limit": {"type": "integer", "minimum": 1, "maximum": 20}}}},
    {"name": "get_client_profile",
     "description": "A client's profile: age, city, client since, risk profile, goal, SWP, relationship (client or lead) and the totals.",
     "parameters": {"type": "object", "properties": {"client_id": {"type": "string"}}, "required": ["client_id"]}},
    {"name": "get_asset_allocation",
     "description": "Which asset classes the client invests in: by product (Equity, Debt, Hybrid, Gold) with value, share and the categories inside each, plus the look-through split into equity, debt, cash and gold.",
     "parameters": {"type": "object", "properties": {"client_id": {"type": "string"}}, "required": ["client_id"]}},
    {"name": "get_holdings",
     "description": "The client's holdings with value, invested amount, gain, category, risk, expense ratio, 3-year return against its benchmark (verdict: beating, in_line or trailing) and whether each is held through NJ or outside NJ.",
     "parameters": {"type": "object", "properties": {
         "client_id": {"type": "string"},
         "asset_class": {"type": "string", "enum": ["Equity", "Debt", "Hybrid", "Gold"]},
         "held_via": {"type": "string", "enum": ["all", "nj", "outside"]},
         "kind": {"type": "string", "enum": ["mf", "stock", "ipo", "bond", "fd", "gold"], "description": "Only this product type."},
         "name": {"type": "string", "description": "Only holdings whose name contains this text."}}, "required": ["client_id"]}},
    {"name": "get_sips",
     "description": "The client's SIPs: scheme, amount, debit day, status (active or stopped), next due date, and the monthly total of active SIPs.",
     "parameters": {"type": "object", "properties": {"client_id": {"type": "string"}}, "required": ["client_id"]}},
    {"name": "get_transactions",
     "description": "The client's recent transactions (SIP instalments, SWPs), including bounced ones.",
     "parameters": {"type": "object", "properties": {
         "client_id": {"type": "string"}, "status": {"type": "string", "enum": ["all", "processed", "bounced"]}}, "required": ["client_id"]}},
    {"name": "get_xray",
     "description": "The client's WealthGenix scan: Wealth Health Score, the result of each check (cost, overlap, performance, allocation, goal, tax), the top issues from the rulebook and the suggested actions and switch ideas (any fund house, through an NJ advisor).",
     "parameters": {"type": "object", "properties": {"client_id": {"type": "string"}}, "required": ["client_id"]}},
    {"name": "get_goal_progress",
     "description": "Progress towards the client's goal at current SIPs: target, projected value, % reached, shortfall and extra SIP needed.",
     "parameters": {"type": "object", "properties": {"client_id": {"type": "string"}}, "required": ["client_id"]}},
    {"name": "get_alerts",
     "description": "Alerts for the client: SIP stopped or bounced, risk profile mismatch, idle cash, money outside NJ, goal at risk, high cost, low score.",
     "parameters": {"type": "object", "properties": {"client_id": {"type": "string"}}, "required": ["client_id"]}},
]


def tools_for(scope: dict) -> list:
    """OpenAI 'tools' array for this role. E-Wealth clients don't get book tools
    and their client_id is filled in by the server."""
    out = []
    for t in TOOLS:
        if t.get("partner_only") and scope["role"] != "partner":
            continue
        params = json.loads(json.dumps(t["parameters"]))
        if scope["role"] == "ewealth":
            params["properties"].pop("client_id", None)
            params.pop("required", None)
        out.append({"type": "function", "function": {"name": t["name"], "description": t["description"], "parameters": params}})
    return out


TOOL_ALIASES = {
    "get_allocation": "get_asset_allocation", "asset_allocation": "get_asset_allocation", "get_asset_classes": "get_asset_allocation",
    "get_portfolio": "get_holdings", "holdings": "get_holdings", "get_funds": "get_holdings", "get_sip": "get_sips", "sips": "get_sips",
    "get_profile": "get_client_profile", "client_profile": "get_client_profile", "get_client": "get_client_profile",
    "get_goal": "get_goal_progress", "goal_progress": "get_goal_progress", "get_score": "get_xray", "xray": "get_xray",
    "get_transaction": "get_transactions", "transactions": "get_transactions", "alerts": "get_alerts",
    "get_clients": "list_clients", "clients": "list_clients", "overview": "book_overview", "get_book_overview": "book_overview",
}
CLIENT_KEYS = ("client_id", "clientId", "clientid", "client", "id", "client_name", "clientName", "customer_id", "investor")


def tidy_call(scope: dict, name, args, open_client=None):
    """Make a small model's tool call usable: a near-miss tool name, arguments
    sent as a JSON string, the client named by name or under another key, or
    no client at all while one is open on the partner's screen. Returns
    (name, args). Scope checks still happen in run_tool."""
    name = str(name or "").strip()
    name = name if any(t["name"] == name for t in TOOLS) else TOOL_ALIASES.get(name.lower(), name)
    if isinstance(args, str):
        try:
            args = json.loads(args or "{}")
        except ValueError:
            args = {}
    args = dict(args) if isinstance(args, dict) else {}
    if name in ("book_overview", "list_clients"):
        return name, {k: v for k, v in args.items() if k in ("filter", "sort", "limit")}
    raw = next((args.pop(k) for k in CLIENT_KEYS if args.get(k) not in (None, "")), None)
    for k in CLIENT_KEYS:
        args.pop(k, None)
    if name != "get_holdings" and args.get("name") and raw is None:
        raw = args.pop("name")
    cid = None
    if raw is not None:
        raw = str(raw).strip()
        ids = {c["id"] for c in _clients_in_scope(scope)}
        if raw in ids:
            cid = raw
        else:
            hit = next((c for c in _clients_in_scope(scope) if c["id"].lower() == raw.lower()), None) or find_client_by_name(scope, raw)
            cid = hit["id"] if hit else raw
    args["client_id"] = cid or open_client
    if args.get("limit") is not None:
        try:
            args["limit"] = max(1, min(50, int(args["limit"])))
        except (TypeError, ValueError):
            args.pop("limit")
    return name, args


def run_tool(scope: dict, name: str, args: dict | None) -> dict:
    args = args or {}
    spec = next((t for t in TOOLS if t["name"] == name), None)
    if not spec:
        allowed = [t["name"] for t in TOOLS if not (t.get("partner_only") and scope["role"] != "partner")]
        return {"error": f"unknown tool {name}. Use one of: {', '.join(allowed)}"}
    if spec.get("partner_only") and scope["role"] != "partner":
        return {"error": "not available for this role"}
    try:
        if name == "book_overview":
            cs = _clients_in_scope(scope)
            cl = [c for c in cs if c["relationship"] == "client"]
            counts = {}
            for c in cs:
                for a in alerts(c):
                    counts[a["key"]] = counts.get(a["key"], 0) + 1
            return {"clients": len(cl), "leads": len(cs) - len(cl),
                    "aumWithNJ": sum(c["summary"]["njValue"] for c in cl),
                    "outsideNJ": sum(c["summary"]["outsideValue"] for c in cs),
                    "sipBookMonthly": sum(c["summary"]["sipMonthly"] for c in cl if True),
                    "avgScore": round(sum(c["xray"]["score"] for c in cl) / max(1, len(cl))),
                    "alertCounts": counts, "asOf": book()["asOf"]}
        if name == "list_clients":
            flt = args.get("filter") or "all"
            cs = _clients_in_scope(scope)
            if flt == "leads":
                cs = [c for c in cs if c["relationship"] == "lead"]
            elif flt == "attention":
                cs = [c for c in cs if any(a["severity"] == "high" for a in alerts(c))]
            elif flt != "all":
                cs = [c for c in cs if any(a["key"] == flt for a in alerts(c))]
            key = {"value": lambda c: -c["summary"]["totalValue"], "outside": lambda c: -c["summary"]["outsideValue"],
                   "score": lambda c: c["xray"]["score"], "sip": lambda c: -c["summary"]["sipMonthly"]}.get(args.get("sort") or "value")
            cs = sorted(cs, key=key)[: int(args.get("limit") or 20)]
            rows = []
            for c in cs:
                row = client_card(c)
                if flt == "attention":
                    row["why"] = "; ".join(a["title"] for a in alerts(c) if a["severity"] == "high")
                elif flt not in ("all", "leads"):
                    row["why"] = next(a["detail"] for a in alerts(c) if a["key"] == flt)
                rows.append(row)
            return {"filter": flt, "count": len(rows), "clients": rows}

        c = get_client(scope, args.get("client_id"))
        if name == "get_client_profile":
            return {"client_id": c["id"], "relationship": c["relationship"], "leadSource": c["leadSource"], **c["profile"],
                    "totalValue": c["summary"]["totalValue"], "invested": c["summary"]["invested"],
                    "njValue": c["summary"]["njValue"], "outsideValue": c["summary"]["outsideValue"], "sipMonthly": c["summary"]["sipMonthly"]}
        if name == "get_asset_allocation":
            return {"client_id": c["id"], "name": c["profile"]["name"], "totalValue": c["summary"]["totalValue"],
                    "byAssetClass": c["summary"]["assetClasses"], "lookThrough": c["summary"]["underlying"],
                    "riskProfile": c["profile"]["riskProfile"]}
        if name == "get_holdings":
            hs = c["holdings"]
            if args.get("asset_class"):
                hs = [h for h in hs if h["assetClass"] == args["asset_class"]]
            if args.get("kind"):
                hs = [h for h in hs if h["kind"] == args["kind"]]
            if args.get("name"):
                hs = [h for h in hs if str(args["name"]).lower() in h["name"].lower()]
            via = args.get("held_via") or "all"
            if via != "all":
                hs = [h for h in hs if (h["source"] == "nj") == (via == "nj")]
            keep = ("name", "kind", "amc", "product", "category", "assetClass", "risk", "ter", "cagr3", "benchmark", "benchmarkCagr3", "vsBenchmark", "verdict", "sip", "rating", "rate", "value", "invested", "gain", "gainPct", "heldVia", "sharedOn", "folio")
            return {"client_id": c["id"], "name": c["profile"]["name"], "count": len(hs),
                    "holdings": [{k: h.get(k) for k in keep if h.get(k) is not None} for h in hs]}
        if name == "get_sips":
            return {"client_id": c["id"], "name": c["profile"]["name"], "activeMonthlyTotal": c["summary"]["sipMonthly"], "sips": c["sips"]}
        if name == "get_transactions":
            st = args.get("status") or "all"
            tx = [t for t in c["transactions"] if st == "all" or t["status"] == st]
            return {"client_id": c["id"], "name": c["profile"]["name"], "transactions": tx[:15]}
        if name == "get_xray":
            x = c["xray"]
            return {"client_id": c["id"], "name": c["profile"]["name"], "score": x["score"], "grade": x["grade"],
                    "checks": x["checks"], "issues": x["issues"][:6], "actions": x["actions"], "njSuggestions": x["njSuggestions"]}
        if name == "get_goal_progress":
            return {"client_id": c["id"], "name": c["profile"]["name"], **(c["xray"].get("goal") or {}), "sipMonthly": c["summary"]["sipMonthly"]}
        if name == "get_alerts":
            return {"client_id": c["id"], "name": c["profile"]["name"], "riskProfile": c["profile"]["riskProfile"], "alerts": alerts(c)}
    except AccessDenied as e:
        return {"error": str(e)}
    return {"error": "unhandled"}


# ---------------------------------------------------------------- what was asked
# A small model (or the rules engine) easily answers the first thing it
# recognises and drops the rest: "how many clients and show their scores in a
# table" came back as a book summary with no table. requirements() lists what a
# question asks for: the format, a count, a qualifier, each topic and each
# client named. asked_note() puts that list at the end of the prompt (the model
# plans against it before writing), and missing() checks the answer against it
# afterwards so the server can ask for one corrected answer.
FORMAT_TABLE = re.compile(r"\b(table|tables|tabular|tabulate[ds]?|grid|columns?|spreadsheet)\b|टेबल|तालिका|ટેબલ|કોષ્ટક", re.I)
FORMAT_LIST = re.compile(r"\b(list|bullets?|bullet points|point[- ]?wise|one by one)\b|सूची|યાદી", re.I)
COUNT_RX = re.compile(r"\b(how many|number of|count of|total number)\b|कितने|कितनी|કેટલા|કેટલી", re.I)
TOP_N = re.compile(r"\b(?:top|best|worst|bottom|first|lowest|highest)\s+(\d{1,2})\b|\b(\d{1,2})\s+(?:best|worst|top|lowest|highest)\b", re.I)
BAD_RX = re.compile(r"\b(bad|badly|poor(?:ly)?|worst|weak(?:est)?|under-?perform\w*|lagg(?:ing|ards?)|trail(?:ing|s)?|losing|loss[- ]making|not (?:doing|performing) well|non[- ]performing)\b"
                    r"|खराब|कमज़ोर|कमजोर|ખરાબ|નબળ", re.I)
# (label for the model, question pattern, words an answer about it must contain)
TOPICS = [
    ("each one's Wealth Health Score", r"\bscores?\b|health score", r"score|/100"),
    ("the SIPs", r"\bsips?\b", r"\bsips?\b"),
    ("the goal", r"\bgoals?\b|\bon track\b", r"goal|target|on track"),
    ("the risk profile", r"risk profile|\brisky\b|\brisk\b", r"risk"),
    ("cost (expense ratio)", r"\bcosts?\b|expense ratio|\bter\b|\bfees?\b", r"cost|expense|\bter\b|fee"),
    ("returns / performance", r"\breturns?\b|\bperform\w*|\bcagr\b|benchmark", r"return|cagr|benchmark|perform|%"),
    ("money outside NJ", r"outside nj|\boutside\b|elsewhere", r"outside"),
    ("asset allocation", r"asset class|allocation|asset mix", r"equity|debt|hybrid|gold"),
    ("overlap", r"\boverlap", r"overlap|same stocks"),
    ("tax", r"\btax\b", r"tax"),
]
ALERT_LABEL = {"sip_stopped": "SIP stopped", "risk_mismatch": "Risk mismatch", "idle_cash": "Idle cash", "outside_assets": "Money outside NJ",
               "goal_at_risk": "Goal at risk", "high_cost": "High cost", "low_score": "Low score"}


def _rows(reply: str) -> int:
    """How many items an answer lists: table body rows or list lines."""
    lines = reply.splitlines()
    table = [x for x in lines if re.match(r"^\s*\|.*\|\s*$", x) and not re.match(r"^\s*\|[\s:|-]+\|\s*$", x)]
    items = [x for x in lines if re.match(r"^\s*(?:[-*•]|\d{1,2}[.)])\s+\S", x)]
    return max(len(table) - 1 if table else 0, len(items))


def requirements(question: str, names=()) -> list:
    """What this question asks for, as [{key, label, check}]. check(reply) is
    True when the answer covers it (None = can't be checked from the text)."""
    q = str(question or "")
    out = []
    if COUNT_RX.search(q):
        out.append({"key": "count", "label": "the number asked for (say the count)", "check": lambda r: bool(re.search(r"\d", r))})
    seen = set()
    for label, qrx, arx in TOPICS:
        if re.search(qrx, q, re.I) and label not in seen:
            seen.add(label)
            out.append({"key": "topic", "label": label, "check": (lambda r, a=arx: bool(re.search(a, r, re.I)))})
    for n in names:
        out.append({"key": "name", "label": f"{n} by name", "check": (lambda r, n=n: n.split()[0].lower() in r.lower())})
    if BAD_RX.search(q):
        out.append({"key": "qualifier", "label": "ONLY the poorly performing items (trailing their benchmark, losses or the lowest returns), weakest first, not every item", "check": None})
    m = TOP_N.search(q)
    if m:
        out.append({"key": "topn", "label": f"{m.group(1) or m.group(2)} items, as asked", "check": None})
    if FORMAT_TABLE.search(q):
        out.append({"key": "format", "label": "FORMAT: a markdown table (header row, | separators, one item per row)",
                    "check": lambda r: bool(re.search(r"^\s*\|[\s:|-]*-{3}[\s:|-]*\|\s*$", r, re.M)) and _rows(r) >= 1})
    elif FORMAT_LIST.search(q):
        out.append({"key": "format", "label": "FORMAT: a list, one item per line", "check": lambda r: _rows(r) >= 2})
    return out


def asked_note(question: str, names=()) -> str:
    """Last line of the system prompt: the checklist the answer must cover."""
    req = requirements(question, names)
    if not req:
        return ""
    items = "; ".join(f"{i + 1}) {r['label']}" for i, r in enumerate(req))
    return ("\nTHIS QUESTION ASKS FOR: " + items + ". Plan the answer around this list, answer EVERY item, in the format asked, "
            "and check your answer against the list before you finish. Do not repeat this list.")


def missing(question: str, reply: str, lang: str = "en", names=()) -> list:
    """Labels of what the answer left out. Topic words are English, so in
    Hindi and Gujarati only the format and the count are checked."""
    reply = reply or ""
    out = []
    for r in requirements(question, names):
        if r["check"] is None or (lang in ("hi", "gu") and r["key"] in ("topic",)):
            continue
        if not r["check"](reply):
            out.append(r["label"])
    return out


def wants_thinking(question: str) -> bool:
    """Questions worth the slower think-first answer (XRAY_LLM_THINKING=auto):
    several things asked at once, or a format ask on top of a detailed question.
    Simple questions ("what is NAV?", "show my SIPs") stay fast."""
    req = requirements(question)
    return len(req) >= 3 or (len(req) >= 2 and depth(question) == "detailed")


def repair_note(miss: list) -> str:
    return ("Your answer above does not yet cover: " + "; ".join(miss) + ". Rewrite the WHOLE answer so it answers every part of the question, "
            "in the format asked, using only the tool results above (call a tool if a figure you need is missing). "
            "Reply with the corrected answer only; do not mention this check.")


def names_in(scope: dict, question: str) -> list:
    """Clients the partner named in the question (so the answer must cover each)."""
    if scope.get("role") != "partner":
        return []
    s = str(question or "").lower()
    return [c["profile"]["name"] for c in _clients_in_scope(scope)
            if any(re.search(rf"\b{re.escape(p)}('?s)?\b", s) for p in c["profile"]["name"].lower().split()[:1] if len(p) >= 3)]


# ---------------------------------------------------------------- offline router
NOT_IN_DATA = r"\b(pan|pan number|phone|mobile number|email|address|(my|his|her|their|annual) income|salary|nominee|bank account|aadhaar|date of birth|dob)\b"
INTENTS = [
    ("partner", r"who is my (nj )?(partner|advis[oe]r|distributor)|\bmy (nj )?partner\b|contact (my )?partner"),
    ("thanks", r"^(thanks|thank you|thx|ok|okay|great|cool|got it)\b[ !.]*$"),
    ("guarantee", r"guarantee|assured return|promise .*return|sure.?shot"),
    ("advice", r"should i (tell|ask|advise|recommend|push)|sell (everything|all)|exit (everything|all)|redeem (everything|all)|should (he|she|they) sell"),
    ("buy", r"\b(can|could|will) you (buy|purchase|invest|place|start)|buy .* for me|place (an |the )?order|invest for me"),
    ("add_outside", r"how (do|can) i (add|import|link|bring)|import|mf ?central|\bcas\b|bought (on|in|through) (another|other|a different)"),
    ("family", r"\b(wife|husband|spouse|father|mother|parents?|son|daughter|brother|sister)('s)? (portfolio|holdings|account|investments|funds|sips)|family (portfolio|x-?ray)"),
    ("brief", r"talking point|call prep|prepare|brief|summar|overview of (this|the) client|before (my|the) (call|meeting)|what should i (discuss|talk|say)|tell me about|who is"),
    ("outside", r"outside|other platform|not (with|through|via) nj|elsewhere|consolidat|held away|another (app|platform|distributor)"),
    ("sips", r"\bsips?\b|systematic|monthly invest|instal"),
    ("fixed", r"\bbonds?\b|\bfds?\b|fixed deposit|deposit"),
    ("gold", r"\bgold\b"),
    ("overlap", r"overlap|same stocks|duplicate|too many (similar )?funds"),
    ("tax", r"\btax|80c|harvest|capital gain"),
    ("risk", r"risk profile|risk appetite|risk level|my risk|high risk|very high|suitab|mismatch|too risky|risky|conservative|aggressive"),
    ("goal", r"\bgoal|target|on track|retire|education|studies|wedding|down payment|shortfall"),
    ("transactions", r"transaction|bounce|redeem|redemption|\bswp\b|withdraw|purchase history|debit|payments? (bounce|fail)|did any payment"),
    ("allocation", r"asset class|एसेट क्लास|એસેટ ક્લાસ|allocation|asset mix|where .*invest|invested in|invest in\b|equity|debt|hybrid|split|diversif|exposure|idle|\bcash\b|sitting"),
    ("cost", r"cost|expense|\bter\b|fees?|commission|cheap"),
    ("xray", r"score|health|x-?ray|\bscan\b|issue|problem|weak|review|improve|fix|action|switch|replace|alternative|what (should|do) i do|next step|do next|where (do|should) i start"),
    ("returns", r"return|gain|profit|loss|perform|cagr|growth|how much (has|did)|benchmark|lagg|trail"),
    ("stocks", r"\b(stocks?|shares?|equities)\b(?! fund)"),
    ("holdings", r"holding|fund|scheme|portfolio|own|hold|invest"),
]
BOOK_FILTERS = [
    ("sip_stopped", r"sip.*(stop|bounc|miss|fail)|(stop|bounc|miss).*sip"),
    ("outside_assets", r"outside|elsewhere|not (with|through|via) nj|other platform|consolidat|held away"),
    ("risk_mismatch", r"risk.*(mismatch|profile)|too risky|unsuitab|riskier"),
    ("idle_cash", r"idle|cash|liquid|overnight"),
    ("goal_at_risk", r"goal|off track|behind"),
    ("high_cost", r"cost|expens|\bter\b"),
    ("attention", r"needs? attention|who should i call|call (first|this week)|priorit|urgent"),
    ("low_score", r"low(est)? score|weak|unhealthy|poor"),
    ("leads", r"\blead|prospect|new client|x-?ray lead"),
]
GENERIC_RX = re.compile(r"\b(top|best|highest|leading|rank)\b.*\b(funds?|schemes?|mfs?|etfs?|stocks?)\b|\b(suggest|recommend)\b(?!.*\b(switch|replace)\b)|\bgood fund\b|\bwhat (is|are) (an? )?(elss|sip|nav|mutual fund|index fund|expense ratio|ter|cagr|xirr|nifty|sensex|arbitrage|debt fund|flexi ?cap|large ?cap|small ?cap|mid ?cap)\b"
                        r"|\b(america|american|united states|britain|canada|australia|singapore|dubai|japan|china|germany|europe)\b", re.I)
BOOK_Q = r"\b(which|what|who|how many|list|show|all|any)\b.*\b(clients?|customers?|investors?|leads?|book|everyone|anyone)\b|\bmy (book|clients|aum)\b|\btotal aum\b|\bsip book\b"


def _first_name(c):
    return c["profile"]["name"].split()[0]


def find_client_by_name(scope, q: str):
    s = q.lower()
    for c in _clients_in_scope(scope):
        parts = c["profile"]["name"].lower().split()
        if any(re.search(rf"\b{re.escape(p)}\b", s) for p in parts if len(p) >= 3):
            return c
    return None


def _route1(scope: dict, question: str, client_id: str | None) -> dict | None:
    """Pick tools for one question without a model. Returns {client, calls:[(name,args)], intent}
    or None when the question is not about the data."""
    q = (question or "").lower().strip()
    if not q:
        return None
    # Market-wide questions ("top 10 funds", "what is an ELSS", anything about another country) are not about the data.
    if (GENERIC_RX.search(q) or re.search(r"\b(US|USA|UK|U\.S\.)\b", question)) and not re.search(r"\b(client|his|her|their|my (sip|holding|portfolio|money|fund|investment|goal|account))\b|\b(i|we) (hold|own|have)\b", q):
        return None
    if scope["role"] == "ewealth":
        me = get_client(scope, None)
        mine = set(me["profile"]["name"].lower().split())
        if any(re.search(rf"\b{re.escape(w)}('s)?\b", q) for c in book()["clients"] if c["id"] != me["id"]
               for w in c["profile"]["name"].lower().split() if len(w) >= 3 and w not in mine):
            return {"intent": "own_only", "calls": []}
    if scope["role"] == "partner":
        for p in book()["partners"]:
            if p["id"] != scope["partner"] and any(re.search(rf"\b{re.escape(w)}\b", q) for w in p["name"].lower().split() if len(w) >= 4):
                return {"intent": "other_partner", "calls": []}
    named = find_client_by_name(scope, q) if scope["role"] == "partner" else None
    is_book = scope["role"] == "partner" and not named and (re.search(BOOK_Q, q) or not client_id)
    if is_book:
        for key, rx in BOOK_FILTERS:
            if re.search(rx, q):
                sort = "outside" if key == "outside_assets" else "score" if key in ("low_score", "attention") else "value"
                return {"intent": "book_filter", "calls": [("list_clients", {"filter": key, "sort": sort})]}
        # "How many clients do I have and show their scores in a table": the count AND one
        # row per client. The overview alone would drop the second half of the question.
        if re.search(r"\bscores?\b|\beach\b|\bevery\b|\btheir\b|\bper client\b|\bnames?\b|\bwho are\b|\blist\b|\bshow\b.*\bclients\b", q) or FORMAT_TABLE.search(q):
            calls = [("list_clients", {"filter": "all", "sort": "score" if re.search(r"\bscores?\b|health", q) else "value"})]
            if COUNT_RX.search(q) or re.search(r"\btotal\b|\baum\b|overview|summary", q):
                calls.insert(0, ("book_overview", {}))
            return {"intent": "book_list", "calls": calls}
        if re.search(r"overview|summary|total|aum|how many|book|sip book|average|how is my|how am i doing", q):
            return {"intent": "book", "calls": [("book_overview", {})]}
        if re.search(r"\b(list|show|all)\b.*clients?|my clients|who are", q):
            return {"intent": "book_list", "calls": [("list_clients", {"filter": "all"})]}
        if not client_id:
            if re.search(r"\b(he|she|his|her|him|they|their|this client)\b", q):
                return {"intent": "no_client", "calls": []}
            other = next((c for c in book()["clients"] if c["partner"] != scope["partner"]
                          and any(re.search(rf"\b{re.escape(w)}\b", q) for w in c["profile"]["name"].lower().split() if len(w) >= 3)), None)
            if other or re.search(r"\bclient\b", q):
                return {"intent": "not_found", "calls": []}
            return None
    target = (named or (get_client(scope, client_id) if (client_id or scope["role"] == "ewealth") else None))
    if not target:
        return None
    cid = target["id"]
    if re.search(NOT_IN_DATA, q):
        return {"intent": "not_available", "client": cid, "calls": []}
    hold = next((h for h in target["holdings"] if (k := " ".join(h["name"].lower().split()[:2])) and len(k) >= 5
                 and (k in q or (len(h["name"].split()[0]) >= 6 and re.search(rf"\b{re.escape(h['name'].split()[0].lower())}\b", q)))), None)
    # A short follow-up ("and his SIPs?") still matches by keywords; nothing matched = not a data question.
    for intent, rx in INTENTS:
        if hold and intent in ("allocation", "returns", "holdings", "stocks", "fixed", "gold", "cost") and not re.search(r"\ball\b|\bmy (holdings|funds|portfolio)\b", q):
            intent, rx = "one_holding", "."
        if re.search(rx, q):
            calls = {
                "partner": [("get_client_profile", {})],
                "thanks": [], "guarantee": [], "buy": [], "add_outside": [], "family": [],
                "advice": [("get_alerts", {}), ("get_goal_progress", {}), ("get_holdings", {})],
                "overlap": [("get_xray", {})], "tax": [("get_xray", {})],
                "stocks": [("get_holdings", {"kind": "stock"})],
                "one_holding": [("get_holdings", {})],
                "brief": [("get_client_profile", {}), ("get_asset_allocation", {}), ("get_alerts", {}), ("get_xray", {})],
                "allocation": [("get_asset_allocation", {})],
                "fixed": [("get_holdings", {"asset_class": "Debt"})],
                "gold": [("get_holdings", {"asset_class": "Gold"})],
                "outside": [("get_holdings", {"held_via": "outside"})],
                "sips": [("get_sips", {}), ("get_alerts", {})],
                "transactions": [("get_transactions", {})],
                "goal": [("get_goal_progress", {})],
                "risk": [("get_alerts", {}), ("get_asset_allocation", {}), ("get_holdings", {})],
                "cost": [("get_xray", {})],
                "xray": [("get_xray", {})],
                "returns": [("get_holdings", {})],
                "holdings": [("get_holdings", {})],
            }[intent]
            if intent == "one_holding":
                calls = [("get_holdings", {"name": hold["name"]})]
            for name, a in calls:
                if scope["role"] == "partner":
                    a["client_id"] = cid
            return {"intent": intent, "client": cid, "calls": calls}
    if named:  # "what about Kavita?" -> brief
        calls = [("get_client_profile", {"client_id": cid}), ("get_asset_allocation", {"client_id": cid}), ("get_alerts", {"client_id": cid}), ("get_xray", {"client_id": cid})]
        return {"intent": "brief", "client": cid, "calls": calls}
    return None


_SPLIT = re.compile(r"\?\s*|;\s*|\s+(?:and also|and then|also|plus|and|,)\s+(?=(?:also\s+)?(?:show|tell|give|list|what|which|who|how|is|are|does|do|can|should|will|her|his|their|my|the|any)\b)", re.I)
NO_SPLIT = {"brief", "advice", "not_available", "own_only", "other_partner", "no_client", "not_found", "thanks", "guarantee", "buy"}


def route(scope: dict, question: str, client_id: str | None, history=None) -> dict | None:
    """Pick tools for a question without a model, honouring what was asked:
    the format (table / list), a qualifier ("bad performance" = only the laggards)
    and every part of a multi-part question ("show her SIPs and is the goal on
    track?" = SIPs + goal, not just the first match)."""
    plan = _route1(scope, question, client_id)
    if plan is None:
        return None
    q = str(question or "")
    plan["fmt"] = "table" if FORMAT_TABLE.search(q) else "list" if FORMAT_LIST.search(q) else None
    plan["bad"] = bool(BAD_RX.search(q))
    if plan["bad"] and plan["intent"] in ("holdings", "xray") and re.search(r"\b(funds?|schemes?|holdings?|investments?)\b", q, re.I):
        # "Which of my funds are doing badly?" = the laggards, not the whole holdings list.
        plan["intent"], plan["calls"] = "returns", [("get_holdings", {"client_id": plan["client"]} if scope["role"] == "partner" else {})]
    if plan.get("client") and plan["intent"] not in NO_SPLIT:
        parts = [x.strip() for x in _SPLIT.split(q) if x and len(x.split()) >= 2]
        subs, seen = [], set()
        for part in parts if len(parts) > 1 else []:
            sp = _route1(scope, part, plan["client"])
            if sp and sp.get("client") == plan["client"] and sp["intent"] not in NO_SPLIT and sp["intent"] not in seen:
                seen.add(sp["intent"])
                sp.update(fmt=plan["fmt"], bad=bool(BAD_RX.search(part)))
                subs.append(sp)
        if len(subs) > 1:
            calls = []
            for sp in subs:
                for c in sp["calls"]:
                    if c not in calls:
                        calls.append(c)
            return {"intent": "multi", "client": plan["client"], "calls": calls, "parts": subs, "fmt": plan["fmt"], "bad": plan["bad"]}
    return plan


def md_table(head, rows):
    """A small markdown table (js/md.js draws it)."""
    clean = lambda v: str(v).replace("|", "/").replace("\n", " ")  # noqa: E731
    return "\n".join(["| " + " | ".join(head) + " |", "|" + "---|" * len(head)] + ["| " + " | ".join(clean(v) for v in r) + " |" for r in rows])


def _who(scope, r):
    return "You" if scope["role"] == "ewealth" else r.get("name", "This client").split()[0]


def write_offline(scope: dict, plan: dict, results: list) -> str:
    """Turn tool results into a plain-language answer (no model)."""
    if plan["intent"] == "multi":
        by_call = {json.dumps(c, sort_keys=True): out for c, out in zip(plan["calls"], results)}
        return "\n\n".join(write_offline(scope, sp, [by_call[json.dumps(c, sort_keys=True)] for c in sp["calls"]]) for sp in plan["parts"])
    res = {name: out for (name, _), out in zip(plan["calls"], results)}
    err = next((o["error"] for o in res.values() if isinstance(o, dict) and o.get("error")), None)
    if err:
        return f"I can't show that: {err}."
    you = scope["role"] == "ewealth"
    intent = plan["intent"]
    table = plan.get("fmt") == "table"

    if intent == "thanks":
        return "You're welcome. Ask me anything else about " + ("your portfolio." if you else "this client or your book.")
    if intent == "guarantee":
        return ("No one can guarantee mutual fund or market returns, and SEBI rules don't allow promising them. What the data can show is past returns and whether "
                + ("your" if you else "the client's") + " current SIPs are on track for the goal; ask about the goal to see that.")
    if intent == "buy":
        return ("I can't place orders. Contact your NJ advisor to invest or start a SIP; they check it against your risk profile first."
                if you else "I can't place orders. Once the client agrees, place it through NJ Partner Desk, after the usual risk-profile check.")
    if intent == "add_outside":
        return ("Use 'Add holdings from outside NJ': upload your CAS (from CAMS / KFintech or MF Central; the password is usually your PAN) or type the funds in. "
                "WealthGenix adds them to your NJ holdings and re-runs the scan. Only you see them unless you share the report with your partner."
                if you else "Ask the client to run a WealthGenix scan with their CAS or MF Central statement and share it with you; the shared holdings then show as 'Outside NJ' here.")
    if intent == "family":
        return ("I can only see your own NJ account. A family member can open WealthGenix from their own E-Wealth login, or you can run a family scan with their consent and their statements."
                if you else "Family members appear here only if they are your clients too. Pick them from the client list.")
    if intent == "other_partner":
        return "You can only see your own client book. Other partners' clients and data are not visible to you."
    if intent == "advice":
        al, g, h = res["get_alerts"]["alerts"], res["get_goal_progress"], res["get_holdings"]
        who = "you" if you else h["name"].split()[0]
        lines = [f"Selling everything is rarely the answer, and it can trigger capital gains tax and exit loads. Here is what the data shows for {who}:"]
        for a in al[:3]:
            lines.append(f"- {a['title']}: {a['detail']}")
        if not al:
            lines.append("- No alerts: the portfolio is in line with the risk profile and goal.")
        vh = [x["name"] for x in h["holdings"] if x.get("risk") == "Very High"]
        if vh and any(a["key"] == "risk_mismatch" for a in al):
            lines.append(f"- The holdings that don't fit the risk profile are {', '.join(vh)}: those are the ones to review, not the whole portfolio.")
        lines.append("Talk it through with your NJ partner before you sell anything." if you else
                     "As the distributor, frame it as a suitability review of those specific holdings; the decision is the client's after that conversation.")
        return "\n".join(lines)
    if intent in ("overlap", "tax"):
        x = res["get_xray"]
        k = next((c for c in x["checks"] if c["key"] == intent), None)
        if not k:
            return "The scan has no " + intent + " finding for " + ("you." if you else "this client.")
        extra = next((i["finding"] for i in x["issues"] if i["category"].lower().startswith(intent[:3])), "")
        return k["fact"] + (" " + extra if extra and intent == "overlap" and extra not in k["fact"] else "") + (" Your partner can help time this before 31 March." if intent == "tax" and you else "")
    if intent == "not_available":
        return ("WealthGenix doesn't show that. It only reads holdings, SIPs, transactions, the risk profile and the goal from NJ, and personal details like PAN, contact details, income or bank accounts are masked or left out. "
                + ("You can see them in your E-Wealth profile." if you else "Check the client's KYC record in Partner Desk, or ask the client."))
    if intent == "own_only":
        return "I can only see your own NJ account, not anyone else's. For a family member's portfolio, they can open WealthGenix in their own E-Wealth login, or you can run a family scan with their consent."
    if intent == "no_client":
        return "Which client do you mean? Open a client from the list, or name them in the question (for example 'Kavita's SIPs')."
    if intent == "not_found":
        return "I can't find that client in your book. You can only see clients mapped to you, plus leads who shared their scan with you."
    if intent == "book":
        b = res["book_overview"]
        ac = b["alertCounts"]
        lines = [f"Your book as of {b['asOf']}: {b['clients']} clients and {b['leads']} lead(s), {inr(b['aumWithNJ'])} with NJ, {inr(b['sipBookMonthly'])}/month in active SIPs, average Wealth Health Score {b['avgScore']}/100.",
                 f"{inr(b['outsideNJ'])} of client money sits outside NJ (shared through scans)."]
        need = [f"{n} with {lbl}" for k, lbl in [("sip_stopped", "a stopped or bounced SIP"), ("risk_mismatch", "a risk-profile mismatch"), ("goal_at_risk", "a goal at risk"), ("idle_cash", "idle cash"), ("outside_assets", "money outside NJ")] if (n := ac.get(k))]
        if need:
            lines.append("Needs attention: " + "; ".join(need) + ".")
        return "\n".join(lines)
    if intent in ("book_filter", "book_list"):
        r = res["list_clients"]
        label = {"all": "clients", "sip_stopped": "clients with a stopped or bounced SIP", "outside_assets": "clients with money outside NJ",
                 "risk_mismatch": "clients whose portfolio is riskier than their risk profile", "idle_cash": "clients with large idle cash",
                 "goal_at_risk": "clients whose goal is at risk", "high_cost": "clients paying high fund costs", "low_score": "clients with a low Wealth Health Score",
                 "leads": "leads", "attention": "clients who need attention (high-severity alerts)"}[r["filter"]]
        if not r["count"]:
            return f"None of your clients are {label.replace('clients ', '', 1)} right now." if r["filter"] != "all" else "Your book is empty."
        b = res.get("book_overview")
        head = (f"You have **{b['clients']} clients** and {b['leads']} lead(s) (as of {b['asOf']}); average Wealth Health Score {b['avgScore']}/100."
                if b else f"{r['count']} {label if r['count'] != 1 else label.replace('clients', 'client', 1).replace('leads', 'lead')}:")
        by_score = r["clients"] and all(r["clients"][i]["score"] <= r["clients"][i + 1]["score"] for i in range(len(r["clients"]) - 1))
        if table:
            # Four narrow columns: the copilot is a side panel.
            alert_txt = lambda c: ", ".join(ALERT_LABEL.get(a, a) for a in c["alerts"][:2]) + (f" +{len(c['alerts']) - 2}" if len(c["alerts"]) > 2 else "") or "None"  # noqa: E731
            body = md_table(["Client", "Score", "Portfolio", "Alerts" if not r["clients"][0].get("why") else "Why"],
                            [[c["name"] + (" (lead)" if c["relationship"] == "lead" else ""), f"{c['score']}/100", inr(c["totalValue"]),
                              c["why"] if c.get("why") else alert_txt(c)] for c in r["clients"]])
        else:
            body = "\n".join(f"{i + 1}. {c['name']} ({c['city']}): {inr(c['totalValue'])}, score {c['score']}/100" + (" (lead)" if c["relationship"] == "lead" else "") + (f". {c['why']}" if c.get("why") else "")
                             for i, c in enumerate(r["clients"]))
        low = [c for c in r["clients"] if c["score"] < 65]
        tail = (f"\n\nLowest first. {', '.join(c['name'].split()[0] for c in low)} {'is' if len(low) == 1 else 'are'} below 65: worth a call this week." if by_score and low and b is not None else "")
        return head + ("\n" if not table else "\n\n") + body + tail

    if intent in ("fixed", "gold"):
        h = res["get_holdings"]
        what = "bonds, FDs or debt funds" if intent == "fixed" else "gold"
        if not h["count"]:
            return f"{'You have' if you else h['name'].split()[0] + ' has'} no {what} in the NJ data."
        rows = []
        for i, x in enumerate(h["holdings"]):
            extra = []
            if x.get("rating"):
                extra.append(f"rated {x['rating']}")
            if x.get("rate"):
                extra.append(f"{x['rate']}% a year")
            if x.get("risk"):
                extra.append(f"{x['risk']} risk")
            rows.append(f"{i + 1}. {x['name']} ({x['category']}{', ' + ', '.join(extra) if extra else ''}): {inr(x['value'])}")
        warn = [x for x in h["holdings"] if x.get("rating") in ("BBB", "A", "Below BBB", "Unrated")]
        tail = ""
        if warn:
            tail = "\n" + "; ".join(f"{x['name']} is rated {x['rating']}: below AAA, so higher credit risk than a bank FD or AAA bond" for x in warn) + "."
        total = sum(x["value"] for x in h["holdings"])
        return f"{inr(total)} in {what}:\n" + "\n".join(rows) + tail
    if intent == "partner":
        p = partner_of(scope)
        if you:
            return f"Your NJ partner is {p['name']} of {p['firm']} ({p['city']}, {p['arn']}). Tap 'Fix this with an NJ partner' in your scan to book a call; they get your report before the call."
        return f"You are {p['name']} ({p['firm']}, {p['arn']}), and {res['get_client_profile']['name']} is mapped to you."
    if intent == "allocation":
        a = res["get_asset_allocation"]
        who = "You invest" if you else f"{a['name'].split()[0]} invests"
        parts = [f"{x['assetClass']} {pct(x['share'])} ({inr(x['value'])}: {', '.join(x['products'])})" for x in a["byAssetClass"]]
        lt = a["lookThrough"]
        look = ", ".join(f"{k} {pct(v['share'])}" for k, v in lt.items() if v["share"] > 0)
        cash = lt.get("cash", {}).get("share", 0)
        idle = (f"\n{pct(cash)} ({inr(lt['cash']['value'])}) is in overnight/liquid funds, which is idle cash for a long-term goal." if cash >= 25 else "")
        return (f"{who} in {len(parts)} asset class{'es' if len(parts) != 1 else ''} worth {inr(a['totalValue'])} in all:\n"
                + "\n".join("- " + x for x in parts)
                + f"\n\nLooking through the funds, the money is {look}. Risk profile: {a['riskProfile']}." + idle)
    if intent == "one_holding":
        h = res["get_holdings"]
        if not h["count"]:
            return "I couldn't find that holding."
        x = h["holdings"][0]
        bits = [f"{x['name']} ({x.get('category') or x.get('product')}) is worth {inr(x['value'])}, {'+' if x['gain'] >= 0 else ''}{pct(x['gainPct'])} on {inr(x['invested'])} invested"]
        if x.get("cagr3") is not None and x.get("kind") == "mf":
            bits.append(f"its 3-year return is {pct(x['cagr3'])} a year")
        if x.get("ter") is not None and x.get("kind") == "mf":
            bits.append(f"expense ratio {pct(x['ter'])}")
        if x.get("rating"):
            bits.append(f"rated {x['rating']}")
        if x.get("sip"):
            bits.append(f"SIP {inr(x['sip']['amount'])}/month ({x['sip']['status']})")
        bits.append(f"held {'through NJ' if x['heldVia'] == 'NJ' else 'outside NJ'}")
        return ", ".join(bits) + "."
    if intent == "returns" and res["get_holdings"]["count"]:
        h = res["get_holdings"]
        whose = "your" if you else h["name"].split()[0] + "'s"
        xs = [x for x in h["holdings"] if x.get("cagr3") is not None]
        if xs and any(x.get("benchmarkCagr3") is not None for x in xs):
            pick = [x for x in xs if x.get("verdict") == "trailing"] if plan.get("bad") else xs
            pick = sorted(pick, key=lambda x: x.get("vsBenchmark") if x.get("vsBenchmark") is not None else x["cagr3"])
            if plan.get("bad") and not pick:
                return f"None of {whose} funds trail their benchmark over 3 years: every one is in line with or ahead of it."
            head = (f"**{len(pick)} of {whose} {len(xs)} funds trail their benchmark** over 3 years (worst first):" if plan.get("bad")
                    else f"3-year return of each of {whose} funds against its benchmark (weakest first):")
            rows = [[x["name"], pct(x["cagr3"]), pct(x["benchmarkCagr3"]),
                     (f"{'+' if x['vsBenchmark'] >= 0 else ''}{x['vsBenchmark']} pts" if x.get("vsBenchmark") is not None else "–"), inr(x["value"])] for x in pick]
            bms = sorted({x.get("benchmark") for x in pick if x.get("benchmark")})
            if table or len(rows) > 1:
                body = md_table(["Fund", "3Y return", "Benchmark", "Gap", "Value"], rows) + (f"\n\nBenchmark: {', '.join(bms)}." if bms else "")
            else:
                body = "- " + f"{rows[0][0]}: {rows[0][1]} a year vs {rows[0][2]} ({', '.join(bms) or 'benchmark'}), {rows[0][3]}; worth {rows[0][4]}"
            tail = ("\n\nThese are the ones to review first" + (" with your NJ advisor." if you else "; compare them with stronger funds in the same category (any fund house) before the call.")) if plan.get("bad") else ""
            return head + "\n\n" + body + tail
        if plan.get("bad"):
            xs = sorted(h["holdings"], key=lambda x: x.get("gainPct", 0))[:3]
            return (f"The weakest of {whose} holdings by gain so far (no benchmark data for these):\n\n"
                    + md_table(["Holding", "Gain", "Invested", "Value"], [[x["name"], f"{'+' if x['gain'] >= 0 else ''}{pct(x['gainPct'])}", inr(x["invested"]), inr(x["value"])] for x in xs]))
    if intent in ("holdings", "outside", "returns", "stocks"):
        h = res["get_holdings"]
        if table and h["count"]:
            head = {"outside": f"{inr(sum(x['value'] for x in h['holdings']))} is held outside NJ in {h['count']} holding(s):",
                    "stocks": f"{inr(sum(x['value'] for x in h['holdings']))} in {h['count']} direct stock(s):",
                    "returns": "Gains on each holding:",
                    "holdings": f"{'You hold' if you else h['name'].split()[0] + ' holds'} {h['count']} investment(s):"}[intent]
            return head + "\n\n" + md_table(["Holding", "Category", "Value", "Gain", "Held"], [[x["name"], x.get("category") or x.get("product") or "", inr(x["value"]),
                                                                                              f"{'+' if x['gain'] >= 0 else ''}{pct(x['gainPct'])}", x["heldVia"]] for x in h["holdings"]])
        if not h["count"]:
            return (("No holdings outside NJ have been added. Use 'Add holdings from outside NJ' to include funds you bought elsewhere." if you else "No holdings outside NJ have been shared.") if intent == "outside" else "No direct stocks in the NJ data." if intent == "stocks" else "No holdings found.")
        rows = []
        for i, x in enumerate(h["holdings"][:10]):
            extra = f", {x['category']}" if x.get("category") and x.get("category") != x.get("product") else ""
            rows.append(f"{i + 1}. {x['name']}{extra}: {inr(x['value'])} ({'+' if x['gain'] >= 0 else ''}{pct(x['gainPct'])} on {inr(x['invested'])}), {x['heldVia']}")
        head = {"outside": f"{inr(sum(x['value'] for x in h['holdings']))} is held outside NJ in {h['count']} holding(s):",
                "stocks": f"{inr(sum(x['value'] for x in h['holdings']))} in {h['count']} direct stock(s):",
                "returns": f"Gains on each holding ({'yours' if you else h['name'].split()[0] + chr(39) + 's'}):",
                "holdings": f"{'You hold' if you else h['name'].split()[0] + ' holds'} {h['count']} investment(s):"}[intent]
        return head + "\n" + "\n".join(rows)
    if intent == "sips":
        s = res["get_sips"]
        if not s["sips"]:
            c = get_client(scope, s["client_id"])
            swp = c["profile"].get("swpMonthly")
            tail = f" There is an SWP paying out {inr(swp)} a month." if swp else ""
            return ("No SIPs are running." if you else f"{s['name'].split()[0]} has no SIPs.") + tail
        rows = [f"{i + 1}. {x['scheme']}: {inr(x['amount'])} on day {x['day']}, {x['status']}" + (f", next {x['nextDue']}" if x.get("nextDue") else "") for i, x in enumerate(s["sips"])]
        if table:
            rows = ["", md_table(["Scheme", "Amount", "Day", "Status", "Next due"], [[x["scheme"], inr(x["amount"]), x["day"], x["status"], x.get("nextDue") or "–"] for x in s["sips"]])]
        stopped = [x for x in s["sips"] if x["status"] != "active"]
        why = next((a["detail"] for a in res.get("get_alerts", {}).get("alerts", []) if a["key"] == "sip_stopped"), None)
        tail = f"\n{len(stopped)} SIP(s) are not running: worth a conversation." if stopped and not you else (f"\n{len(stopped)} SIP(s) have stopped. Contact your NJ advisor to restart them." if stopped else "")
        return f"Active SIPs total {inr(s['activeMonthlyTotal'])} a month:\n" + "\n".join(rows) + (f"\nWhy: {why}" if why else "") + tail
    if intent == "transactions":
        t = res["get_transactions"]["transactions"]
        if not t:
            return "No recent transactions."
        bounced = [x for x in t if x["status"] == "bounced"]
        rows = [f"{x['date']}: {x['type']} {inr(x['amount'])} in {x['scheme']} ({x['status']})" for x in t[:8]]
        return ("Recent transactions:\n" + "\n".join(rows) + (f"\n{len(bounced)} instalment(s) bounced." if bounced else ""))
    if intent == "goal":
        g = res["get_goal_progress"]
        gl = g.get("goal") or {}
        line = (f"Goal '{gl.get('name')}': {inr(gl.get('amount'))} in {gl.get('years')} years. At {inr(g.get('sipMonthly'))}/month of SIPs the projection is {inr(g.get('projected'))}, "
                f"{g.get('progress')}% of the target")
        if g.get("shortfall"):
            line += f", short by {inr(g['shortfall'])}. About {inr(g.get('extraSipNeeded'))}/month more SIP would close the gap."
        else:
            line += ", so the goal is on track."
        return line
    if intent == "risk":
        al = [a for a in res["get_alerts"]["alerts"] if a["key"] == "risk_mismatch"]
        a = res["get_asset_allocation"]
        eq = a["lookThrough"]["equity"]["share"]
        vh = [x["name"] for x in res["get_holdings"]["holdings"] if x.get("risk") == "Very High"]
        vh_line = f" Very High risk holdings: {', '.join(vh)}." if vh and not al else ""
        if a["riskProfile"] == "Not profiled":
            return (f"There is no risk profile on record. Equity is {pct(eq)} of the portfolio.{vh_line} "
                    + ("Complete your risk profile with your NJ advisor so suggestions can be checked against it." if you else "Do the client's risk profiling first: AMFI requires it before you recommend schemes."))
        if al:
            return f"Risk profile: {a['riskProfile']}. {al[0]['detail']} " + ("Review this with your NJ partner." if you else "Re-check suitability with the client before any new purchase.")
        return f"Risk profile: {a['riskProfile']}. Equity is {pct(eq)} of the portfolio, which is within the usual range for that profile.{vh_line}"
    if intent in ("xray", "cost"):
        x = res["get_xray"]
        if intent == "cost":
            k = next((c for c in x["checks"] if c["key"] == "cost"), None)
            return (k["fact"] if k else "No cost data.") + (" " + x["issues"][0]["finding"] if x["issues"] and x["issues"][0]["category"] == "Cost" else "")
        top = "\n".join(f"{i + 1}. {a['title']}: {a['detail']}" for i, a in enumerate(x["actions"][:3]))
        iss = "; ".join(i["finding"] for i in x["issues"][:2])
        sw = "; ".join(f"{s['replace']} → {s['with']} ({s['uplift']})" for s in x["njSuggestions"][:2])
        return (f"Wealth Health Score {x['score']}/100 ({x['grade']}). Biggest issues: {iss or 'none'}\nTop actions:\n{top}"
                + (f"\nOptions to compare (any fund house, through an NJ advisor): {sw}." if sw else ""))
    if intent == "brief":
        p, a, al, x = res["get_client_profile"], res["get_asset_allocation"], res["get_alerts"]["alerts"], res["get_xray"]
        first = p["name"].split()[0]
        mix = ", ".join(f"{y['assetClass']} {pct(y['share'])}" for y in a["byAssetClass"])
        out = [f"{p['name']}, {p['age']}, {p['city']}. {'Lead from ' + p['leadSource'] if p['relationship'] == 'lead' else 'Client since ' + p['clientSince']}. Risk profile: {p['riskProfile']}.",
               f"Portfolio {inr(p['totalValue'])} ({inr(p['njValue'])} with NJ{', ' + inr(p['outsideValue']) + ' outside' if p['outsideValue'] else ''}); {mix}. SIPs {inr(p['sipMonthly'])}/month. Score {x['score']}/100.",
               f"Goal: {p['goal']['name']}, {inr(p['goal']['amount'])} in {p['goal']['years']} years."]
        if al:
            out.append("Talking points:\n" + "\n".join(f"{i + 1}. {z['title']}: {z['detail']}" for i, z in enumerate(al[:4])))
        elif x["actions"]:
            out.append("Talking points:\n" + "\n".join(f"{i + 1}. {z['title']}: {z['detail']}" for i, z in enumerate(x["actions"][:3])))
        if you:
            return "\n".join(out[1:])
        return "\n".join(out) + f"\nKeep the conversation to suitability for {first}'s risk profile and goal."
    return "I found the data but couldn't phrase an answer. Try asking about asset classes, holdings, SIPs, goal or score."


def help_text(scope: dict, client_name: str | None) -> str:
    if scope["role"] == "partner":
        who = client_name.split()[0] if client_name else "a client"
        return ("I answer from your NJ client data. Try: 'Which asset classes does " + who + " invest in?', 'Show " + who + "'s SIPs', "
                "'Is the portfolio within the risk profile?', 'Give me talking points for my call', or about the whole book: "
                "'Which clients have stopped SIPs?', 'Who has money outside NJ?'")
    return ("I can answer from your NJ E-Wealth account: try 'Which asset classes am I invested in?', 'Show my SIPs', "
            "'Am I on track for my goal?' or 'What should I fix first?'")


# ---------------------------------------------------------------- model prompt
# How every chat answer is laid out (web chat, E-Wealth and partner copilot).
# The browser shows this small markdown subset as lists and tables (js/md.js),
# and server.clean_reply(md=True) keeps it, so answers are never one run-on paragraph.
CHAT_FORMAT = (
    "\nFORMAT. The chat shows simple markdown. Start with a one-sentence direct answer, then structure the rest:"
    "\n- Rankings, top-N lists and comparisons with figures: a markdown table with a header row, one item per row, "
    "for example | # | Scheme | Category | 3Y return |. Add a column (AUM, source) only when you actually have those figures. "
    "A numbered list (1. Scheme (Category): figure) is also fine."
    "\n- Several points, steps or options: a numbered list or '- ' bullets, ONE point per line."
    "\n- **Bold** the key term or the main number. At most one short '### ' heading."
    "\n- Never squeeze a list into one line or one paragraph. No HTML, no code blocks."
    "\n- End with the source and its date when you give market figures."
    "\n- Charts: the app draws charts itself from the real data. Never draw text or ASCII charts and never make up "
    "numbers for one; if a chart is asked for, give the figures as a short table."
    "\nLENGTH. Fit the answer to the question, never pad it and never stop mid-answer: a simple one-fact question gets "
    "2 to 4 plain sentences; a normal question gets the answer plus the key points explained; a detailed, 'explain', "
    "'compare', 'plan' or multi-part question gets every part answered in full. Always finish your last sentence. "
    "The ANSWER LENGTH line at the end says which one this question is.")


# ---------------------------------------------------------------- answer length
# The chat answer's length follows the question: "what is NAV?" gets a few
# sentences, "explain ELSS vs PPF and which suits me" gets a full answer.
# depth() picks the size; length_note() tells the model (last line of the system
# prompt, so the cached prefix stays the same) and chat_budget() gives the
# max_tokens with room to spare, so a long answer is not cut off mid-sentence.
_DETAIL = re.compile(
    r"\b(explain|explanation|in detail|detail(ed|s)?|elaborate|step[- ]by[- ]step|steps|guide|walk me through|"
    r"compare|comparison|difference|differences|vs\.?|versus|pros and cons|advantages|disadvantages|benefits|"
    r"plan|planning|strategy|roadmap|how (do|can|should) (i|we)|how to|why|review|analy[sz]e|analysis|"
    r"breakdown|break down|everything|all about|tell me about|options|ways|tips|suggest|recommend|"
    r"top \d+|list|talking points|brief me|prepare|summar|overview|full|complete|more|continue|go on|elaborate)\b"
    r"|विस्तार|समझा|तुलना|अंतर|फर्क|कैसे|क्यों|योजना|वિગત|વિસ્તાર|સમજાવ|સરખામણી|તફાવત|કેવી રીતે|કેમ|યોજના", re.I)
_SIMPLE = re.compile(
    r"^\s*(what('s| is| are| does)|define|meaning of|full form|who is|when (is|does|was)|"
    r"how much|how many)\b|^\s*(hi|hello|hey|thanks|thank you|ok|okay|namaste)\b"
    r"|क्या है|શું છે", re.I)


def depth(question: str) -> str:
    """'short', 'normal' or 'detailed' for one chat question (any language)."""
    q = re.sub(r"\s+", " ", str(question or "")).strip()
    words = len(q.split())
    parts = q.count("?") + len(re.findall(r"\b(and also|also|as well as|plus|and (how|why|what|which|when|where|should|can|is|are|do|does))\b", q, re.I))
    if words >= 22 or parts >= 2 or (_DETAIL.search(q) and words >= 3):
        return "detailed"
    if words <= 8 and _SIMPLE.search(q):
        return "short"
    return "normal"


LENGTH_NOTE = {
    "short": "\nANSWER LENGTH for this question: SHORT. It is a simple question: answer it in 2 to 4 plain sentences "
             "(about 40 to 80 words), no heading.",
    "normal": "\nANSWER LENGTH for this question: MEDIUM. Give the direct answer, then the key points with a line of "
              "explanation each (about 120 to 220 words); a list or table where there are several items.",
    "detailed": "\nANSWER LENGTH for this question: DETAILED. Answer every part of the question in full: a short '### ' "
                "heading or a table for each part where it helps, explain each point in a line or two with figures or a "
                "'for example', and end with 1 to 2 practical next steps (about 250 to 450 words). Finish the answer; "
                "do not stop mid-list.",
}
# Tokens per depth. Hindi and Gujarati take about 3x the tokens of English, and
# a table or list takes more than a paragraph, so the budget is well above the word target.
BUDGET = {"short": 500, "normal": 900, "detailed": 1600}


def length_note(question: str) -> str:
    return LENGTH_NOTE[depth(question)]


def chat_budget(question: str, lang: str = "en") -> int:
    n = BUDGET[depth(question)]
    return n * 2 if lang in ("hi", "gu") else n


def system_prompt(scope: dict, client_id: str | None, agent_text: str, role_text: str, lang_note: str = "", extra: str = "") -> str:
    """Static text first (agent_text + role_text, the same on every message, so a
    prefix cache can reuse it), then `extra` and the per-user context."""
    p = partner_of(scope)
    if scope["role"] == "partner":
        ctx = f"\nYou are talking to NJ partner {p['name']} ({p['firm']}, {p['arn']}), not to an investor."
        if client_id:
            c = get_client(scope, client_id)
            ctx += f"\nThe partner has client {c['profile']['name']} (client_id {c['id']}) open. 'This client', 'he', 'she' or 'they' means this client."
        else:
            ctx += "\nNo client is open: questions are about the whole book unless a client is named (use list_clients to find their client_id)."
        base = role_text
    else:
        c = get_client(scope, None)
        ctx = (f"\nYou are inside NJ E-Wealth, talking to the account holder {c['profile']['name']}. Their NJ partner is {p['name']} ({p['arn']})."
               " Their NJ holdings come directly from NJ (no CAS upload needed). Use the tools for any question about their own money.")
        base = agent_text + "\n\n" + role_text
    return (base + extra + ctx + f"\nData as of {book()['asOf']}. All data is a MOCK demo book."
            "\nDefault market: India. 'Top funds', tax rules, rates and products mean India unless the user names another country; "
            "if they name one (for example the US), answer for that country and say WealthGenix data covers Indian schemes only."
            "\nNever state a number that is not in a tool result or the live market data. If neither has it, say so."
            "\nNJ is the platform, not the product: never push NJ Mutual Fund's own schemes. Any scheme can be bought through their NJ advisor; the call to action is 'Contact your NJ advisor', never 'open the E-Wealth app'."
            + CHAT_FORMAT + lang_note)
