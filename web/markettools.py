"""Market-data tools the chat model can call (all three chats).

The model decides what to look up; these tools only fetch real data:
  rank_funds    every Indian mutual fund ranked by return: trailing 1/3/5
                years, one calendar year (2022) or one financial year
                (FY 2022-23), any category, best or worst first (AMFI NAVs).
  fund_returns  one scheme's returns: trailing and year by year.

parse_rank(question) reads a loosely worded ranking question ("top 10 which
gave the highest returns in year 2022") so the server can hand the ranking to
the model as context too. A model without function calling, or a small one
that forgets to call the tool, still answers from real numbers.

Nothing about the visitor is ever sent anywhere: these tools read AMFI data
only (marketdata.py), keyed by the question's period / year / category.
"""
import re
from datetime import date

import marketdata

CATEGORIES = list(marketdata.CATEGORY_KEYS)
# Loose words -> category (checked in order, longest first).
CAT_WORDS = [
    (r"large\s*(&|and)\s*mid\s*-?\s*cap", "Large & Mid Cap"), (r"large\s*-?\s*cap|bluechip|blue chip", "Large Cap"),
    (r"mid\s*-?\s*cap", "Mid Cap"), (r"small\s*-?\s*cap", "Small Cap"), (r"flexi\s*-?\s*cap", "Flexi Cap"),
    (r"multi\s*-?\s*cap", "Multi Cap"), (r"multi\s*-?\s*asset", "Multi Asset"), (r"\bfocused\b", "Focused"),
    (r"\bvalue\b|\bcontra\b", "Value"), (r"\belss\b|tax\s*sav(er|ing)", "ELSS"),
    (r"sector(al)?|thematic|theme", "Thematic"), (r"\bindex\b|\betfs?\b|passive", "Index"),
    (r"balanced\s*advantage|\bbaf\b|dynamic asset", "Balanced Advantage"), (r"aggressive\s*hybrid", "Aggressive Hybrid"),
    (r"arbitrage", "Arbitrage"), (r"corporate\s*bond", "Corporate Bond"), (r"\bgilt", "Gilt"),
    (r"overnight", "Overnight"), (r"\bliquid\b", "Liquid"),
]
NON_MF = re.compile(r"\b(ipos?|stocks?|shares?|equities|bonds?|fds?|fixed[ -]?incomes?|fixed deposits?|deposits?|ncds?|debentures?|"
                    r"t-?bills?|g-?secs?|ppf|nsc|scss|kvp|sgbs?|sovereign gold|gold|silver|crypto|bitcoin|reits?|invits?|real estate|"
                    r"insurance|nps|companies|company)\b(?!\s+(mutual\s+)?(funds?|schemes?|etfs?)\b)"
                    r"|आईपीओ|शेयर|एफडी|बॉन्ड|આઈપીઓ|શેર|એફડી|બોન્ડ", re.I)
FUND = re.compile(r"\b(funds?|fund|fands?|schemes?|mfs?|mutual|etfs?|elss)\b|फंड|स्कीम|ફંડ|સ્કીમ", re.I)
RANK = re.compile(r"\b(top|best|highest|leading|rank(ed|ing)?|performing|performers?|most|maximum|max|worst|lowest|least|"
                  r"poorest|bottom|gainers?|losers?|outperform\w*|sabse|sabase|sauthi|sau thi|zyada|jyada|vadhu|vadhare)\b|टॉप|सबसे|बेस्ट|ટોપ|સૌથી|શ્રેષ્ઠ", re.I)
RETURN = re.compile(r"\b(returns?|gave|given|provided|delivered|made|earned|grew|growth|gain(ed|s)?|performance|perform(ed|ing)?|cagr)\b"
                    r"|रिटर्न|રિટર્ન", re.I)
WORST = re.compile(r"\b(worst|lowest|least|poorest|bottom|losers?)\b", re.I)


def _year2(y):
    y = int(y)
    return y + 2000 if y < 100 else y


def parse_year(q):
    """(year, fy) asked for, or (None, False). FY 2022-23 -> (2022, True);
    "FY23" / "FY 2023" -> (2022, True) (the FY that ENDS in 2023); "in 2022",
    "year 2022", "CY2022" -> (2022, False); "this year" -> (current, False)."""
    s = q or ""
    m = re.search(r"\b(?:fy|financial\s+year|fiscal(?:\s+year)?)\s*'?(\d{4}|\d{2})(?!\d)(?:\s*[-–/]\s*'?(\d{4}|\d{2})(?!\d))?", s, re.I)
    if m:
        a = _year2(m.group(1))
        return (a, True) if m.group(2) else (a - 1, True)
    m = re.search(r"\b(20[0-4]\d)\s*[-–/]\s*(\d{2})\b(?!\s*(?:rs|rupees|₹|%))", s)
    if m and _year2(m.group(2)) == int(m.group(1)) + 1:
        return int(m.group(1)), True
    m = re.search(r"(?<![₹\d.,])\b(?:cy\s*)?(20[0-4]\d)\b(?!\s*(?:rs\b|rupees|₹|/-|k\b|%|\d))", s, re.I)
    if m and not re.search(r"(₹|\brs\.?|inr)\s*$", s[:m.start()], re.I):
        return int(m.group(1)), False
    if re.search(r"\b(this|current) (calendar )?year\b|\bytd\b|year to date|so far this year|इस साल|આ વર્ષે", s, re.I):
        return date.today().year, False
    return None, False


def parse_rank(question):
    """A ranking request in the question, however loosely worded, or None.
    "top 10 which provided highest returns in year 2022" -> {n: 10, year: 2022}."""
    s = question or ""
    if not RANK.search(s):
        return None
    year, fy = parse_year(s)
    lo = s.lower()
    cat = next((c for rx, c in CAT_WORDS if re.search(rx, lo)), None)
    fundish = bool(FUND.search(s)) or bool(cat)  # "best flexi cap over 3 years" is about funds
    loose = not fundish and (RETURN.search(s) or year) and not NON_MF.search(s)
    if fundish and NON_MF.search(s) and not FUND.search(NON_MF.sub("", s)):
        return None  # "top 10 stocks" / "best FDs": not mutual funds
    if not (fundish or loose):
        return None
    if re.search(r"\b(aum|assets under management|fund size|largest|biggest)\b", s, re.I):
        return None  # fund size, not returns
    period = 1 if re.search(r"\b(1|one)[ -]?(year|yr|y)\b|last year|past year|12[ -]?months?", lo) else \
        5 if re.search(r"\b(5|five)[ -]?(years?|yrs?|y)\b", lo) else 3
    m = re.search(r"(?:top|best|worst|bottom|टॉप|ટોપ)\s*(\d{1,2})\b|\b(\d{1,2})\s*(?:best|top|worst|mutual|funds?|schemes?|फंड|ફંડ)", lo)
    n = max(3, min(25, int(m.group(1) or m.group(2)) if m else 10))
    return {"n": n, "period": period, "category": cat, "year": year, "fy": fy,
            "order": "worst" if WORST.search(s) else "best", "assumedFunds": not fundish}


TOOLS = [
    {"type": "function", "function": {
        "name": "rank_funds",
        "description": "Rank every Indian mutual fund (Direct Plan, Growth; AMFI NAVs) by return. Use for ANY question about "
                       "top / best / worst / highest-return funds: over the last 1, 3 or 5 years (period), in one calendar "
                       "year (year, e.g. 2022 = 1 Jan to 31 Dec 2022) or one financial year (year + fy=true, e.g. 2022 = "
                       "FY 2022-23). Optional category. Returns real schemes with their returns and the data date.",
        "parameters": {"type": "object", "properties": {
            "period": {"type": "integer", "enum": [1, 3, 5], "description": "Trailing years (ignored when year is given)"},
            "year": {"type": "integer", "description": "A calendar year such as 2022 (or the start year of a financial year)"},
            "fy": {"type": "boolean", "description": "true: year means the financial year starting 1 April of that year"},
            "category": {"type": "string", "enum": CATEGORIES},
            "n": {"type": "integer", "description": "How many schemes (default 10, max 25)"},
            "order": {"type": "string", "enum": ["best", "worst"]},
        }}}},
    {"type": "function", "function": {
        "name": "fund_returns",
        "description": "One mutual fund scheme's returns by name: 1/3/5-year CAGR and the return in each calendar and "
                       "financial year since 2013, from AMFI NAVs. Use for questions like 'how did <fund> do in 2022'.",
        "parameters": {"type": "object", "properties": {"name": {"type": "string", "description": "The scheme name as asked"}},
                       "required": ["name"]}}},
]
NAMES = {t["function"]["name"] for t in TOOLS}


def _int(v, default=None):
    try:
        return int(v)
    except (TypeError, ValueError):
        return default


def rank(args):
    a = args if isinstance(args, dict) else {}
    cat = a.get("category")
    cat = next((c for c in CATEGORIES if str(cat or "").lower() == c.lower()), None) or \
        next((c for rx, c in CAT_WORDS if re.search(rx, str(cat or "").lower())), None)
    year = _int(a.get("year"))
    if year and year < 100:
        year += 2000
    fy = bool(a.get("fy")) and bool(year)
    r = marketdata.top(_int(a.get("period"), 3), _int(a.get("n"), 10), cat, year=year, fy=fy,
                       order="worst" if str(a.get("order") or "").lower() == "worst" else "best")
    return shape(r)


def shape(r):
    """What the model sees: plain facts, the data date, and why a list is empty."""
    if r.get("state") != "ready":
        return {"available": False, "note": "The AMFI ranking is still loading (or AMFI can't be reached). Say so and ask "
                "the user to try again in a minute. Do not list any schemes from memory."}
    out = {"available": True, "source": "AMFI daily NAVs, Direct Plan - Growth, schemes open today", "navsAsOf": r.get("asOf"),
           "category": r.get("category") or "all active equity and hybrid funds", "order": r.get("order", "best"),
           "schemesCompared": r.get("total")}
    if r.get("year"):
        lab = r.get("label") or {}
        out.update(rankedBy=f"return in {lab.get('name')} ({lab.get('from')} to {lab.get('to')})"
                   + (" - year not finished, return so far" if lab.get("partial") else ""))
        if r.get("reason"):
            yrs = r.get("years") or []
            out["note"] = {
                "future": f"{r['year']} has not happened yet, so there are no returns for it.",
                "before-direct": f"Direct plans began on 1 Jan 2013, so year-by-year Direct Plan returns start in {marketdata.FIRST_YEAR}.",
                "no-data": "No year-by-year returns are available for that year.",
            }.get(r["reason"], "") + (f" Years available: {yrs[0]} to {yrs[1]}." if yrs else "") + \
                " Offer the ranking by 1, 3 or 5-year return instead. Never guess figures."
    else:
        out["rankedBy"] = f"{r.get('period')}-year return (annualised CAGR) up to {r.get('asOf')}"
    out["schemes"] = [{"rank": i + 1, "name": x["name"], "category": x["category"], "fundHouse": x.get("amc"),
                       "returnPct": x["ret"]} for i, x in enumerate(r.get("list") or [])]
    return out


def lookup(args):
    """One scheme by name, from the cached ranking table (has year-by-year
    returns) or, failing that, the AMFI search."""
    name = str((args or {}).get("name") or "").strip()
    if len(name) < 3:
        return {"error": "Give the scheme's name."}
    words = [w for w in re.findall(r"[a-z0-9&]+", name.lower()) if w not in ("fund", "direct", "plan", "growth", "the", "mutual", "scheme")]
    rows = marketdata._top.get("rows") or []
    if not rows:
        disk = marketdata._load_disk()
        rows = (disk or {}).get("rows") or []
    hits = [r for r in rows if all(w in r["name"].lower() for w in words)] if words else []
    if hits:
        hits.sort(key=lambda r: len(r["name"]))
        r = hits[0]
        return {"found": True, "name": r["name"], "fundHouse": r.get("amc"), "category": r.get("category"), "navDate": r.get("navDate"),
                "cagr1": r.get("cagr1"), "cagr3": r.get("cagr3"), "cagr5": r.get("cagr5"),
                "calendarYearReturns": r.get("cy") or {}, "financialYearReturns (key = FY start year)": r.get("fy") or {},
                "otherMatches": [h["name"] for h in hits[1:4]], "source": "AMFI daily NAVs, Direct Plan - Growth"}
    try:
        found = marketdata.search(name, limit=5)
        if not found:
            return {"found": False, "note": f"No scheme named like '{name}' in AMFI's list. Ask the user to check the name."}
        s = marketdata.scheme(found[0]["code"])
        return {"found": True, "name": s.get("name"), "fundHouse": s.get("fundHouse"), "category": s.get("sebiCategory"),
                "navDate": s.get("navDate"), "cagr1": s.get("cagr1"), "cagr3": s.get("cagr3"), "cagr5": s.get("cagr5"),
                "calendarYearReturns": s.get("cy") or {}, "financialYearReturns (key = FY start year)": s.get("fy") or {},
                "source": "AMFI daily NAVs (mfapi.in)"}
    except Exception as e:  # noqa: BLE001 - AMFI unreachable
        return {"found": False, "note": f"AMFI data could not be reached ({type(e).__name__}). Say so; do not guess returns."}


def run(name, args):
    if name == "rank_funds":
        return rank(args)
    if name == "fund_returns":
        return lookup(args)
    return {"error": f"unknown tool {name}"}


def context(question, info=None):
    """The ranking this question asks for, as prompt text (or ""). Given to
    the model on every path, so an endpoint without function calling, or a
    model that skips the tool, still answers from real AMFI numbers."""
    rq = parse_rank(question)
    if not rq:
        return ""
    import json
    data = rank({"period": rq["period"], "year": rq["year"], "fy": rq["fy"], "category": rq["category"],
                 "n": rq["n"], "order": rq["order"]})
    if info is not None:  # for the chat log
        info.append(("AMFI ranking by " + str(data.get("rankedBy")) + f", {len(data.get('schemes') or [])} schemes"
                     + (f", {data.get('category')}" if rq["category"] else "") + (", worst first" if rq["order"] == "worst" else "")
                     + (" (question had no 'fund': read as mutual funds)" if rq["assumedFunds"] else "")
                     + (f" - {data['note']}" if data.get("note") else "")) if data.get("available")
                    else "AMFI ranking asked for, but it is still loading or AMFI can't be reached")
    note = (" The question doesn't say what kind of investment; it is read as Indian mutual funds (say so in one short line, and "
            "offer stocks via a new question)." if rq["assumedFunds"] else "")
    return ("\n\nAMFI RANKING FOR THIS QUESTION (real data; use these schemes and figures exactly, in a table with the "
            "dates it covers and the NAV date; never add schemes from memory):" + note + "\n"
            + json.dumps(data, ensure_ascii=False) + "\n")


TOOL_NOTE = ("\n\nTOOLS: you can look things up before answering. rank_funds = any top/best/worst funds question (by 1/3/5-year "
             "return, a calendar year like 2022, or a financial year). fund_returns = one named scheme's returns, including a "
             "given year. web_search (when offered) = stocks, IPOs, indices, gold, rates, news, AUM. Use a tool whenever the "
             "answer needs figures; never quote returns from memory. If a tool says data is unavailable, say so plainly and "
             "offer what you can do instead. Answer every question the user asks, even loosely worded ones: work out what "
             "they most likely mean, say how you read it in a few words, and answer.\n")
