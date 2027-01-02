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
    (r"nifty\s*-?\s*(50\s*)?(index\s*)?(mutual\s*)?(funds?|schemes?)\b", "Nifty 50"),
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
# "i want invest 5000 monthly which fund best give me name": a request for advice,
# not for a ranking. The top of an all-fund return ranking is sector and theme
# funds (pharma, defence, one country), which the 2026-12-21 careless-user test
# showed being offered to a first-time SIP investor as "the best funds".
ADVICE = re.compile(r"\b(i want|i wanna|i wish|for me|should i|shud i|can i|me invest|my (sip|money|salary)|i (have|can put|can invest)|"
                    r"suggest|recommend|give me (a |the )?names?|tell me (a |the )?names?|good for|mere liye|mujhe|konsa|kaunsa|kya lu|"
                    r"which (one|fund|scheme) (is |should |shud |to )?(best|good|better|buy|invest|choose|pick|select))\b"
                    r"|मेरे लिए|मुझे|कौन सा|મારા માટે|મારે|કયું", re.I)
EXPLICIT = re.compile(r"\b(top|bottom)\s*\d|\b\d{1,2}\s*(best|top|worst)\b|\branking\b|\bperform\w*|\bhighest\b|\bcagr\b", re.I)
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


def is_advice(question) -> bool:
    """'which fund is best for me' with no category, year or return asked for."""
    s = question or ""
    if not (ADVICE.search(s) and RANK.search(s) and FUND.search(s)):
        return False
    lo = s.lower()
    return not (any(re.search(rx, lo) for rx, _ in CAT_WORDS) or parse_year(s)[0] or EXPLICIT.search(s) or RETURN.search(s))


ADVICE_NOTE = ("\n\nFUND-CHOICE QUESTION: the visitor asks which fund is best for them but names no category. Do not name any "
               "scheme and do not write any return figure or table in this answer (you have no ranking for it). Say which kind "
               "of fund fits and why, ask in one line for their goal, years and comfort with ups and downs, and offer to show "
               "the top funds of that kind (for example \"top flexi cap funds\") if they want names.\n")


def parse_rank(question):
    """A ranking request in the question, however loosely worded, or None.
    "top 10 which provided highest returns in year 2022" -> {n: 10, year: 2022}."""
    s = question or ""
    if not RANK.search(s):
        return None
    year, fy = parse_year(s)
    lo = s.lower()
    cat = next((c for rx, c in CAT_WORDS if re.search(rx, lo)), None)
    if ADVICE.search(s) and not (cat or year or EXPLICIT.search(s) or RETURN.search(s)):
        return None  # "which fund is best for me": advice (kind of fund, goal, risk), not a return ranking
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
TOOLS.append({"type": "function", "function": {
    "name": "sip_calculator",
    "description": "Future value of a monthly SIP and/or a one-time (lumpsum) investment at an assumed yearly return; "
                   "or, with target_amount, the monthly SIP (or lumpsum today) needed to reach a goal. "
                   "Use for ANY 'how much will I have' / 'how much SIP do I need for ₹X' question; never do this maths yourself.",
    "parameters": {"type": "object", "properties": {
        "target_amount": {"type": "number", "description": "Goal amount in rupees, when the question asks how much to invest to reach it"},
        "monthly": {"type": "number", "description": "Monthly SIP in rupees (0 if none)"},
        "lumpsum": {"type": "number", "description": "One-time amount in rupees invested at the start (0 if none)"},
        "years": {"type": "number", "description": "How many years"},
        "annual_return_pct": {"type": "number", "description": "Assumed yearly return in percent, e.g. 12"},
    }, "required": ["years", "annual_return_pct"]}}})
NAMES = {t["function"]["name"] for t in TOOLS}


def _inr(v):
    """₹ amount the Indian way: 50,45,760 (and lakh / crore in words)."""
    v = round(v)
    s, neg = str(abs(v)), v < 0
    head, tail = s[:-3], s[-3:]
    while len(head) > 2:
        tail, head = head[-2:] + "," + tail, head[:-2]
    txt = ("-" if neg else "") + "₹" + (head + "," if head else "") + tail
    words = f"₹{abs(v) / 1e7:.2f} crore" if abs(v) >= 1e7 else f"₹{abs(v) / 1e5:.2f} lakh" if abs(v) >= 1e5 else ""
    return txt + (f" ({words})" if words else "")


def calculate(args):
    """SIP: FV = P x ((1+i)^n - 1) / i x (1+i), i = r/12, paid at the start of each month
    (how Indian SIP calculators, e.g. AMFI's, show it). Lumpsum: P x (1+r)^years."""
    if args.get("target_amount"):
        return goal(args)
    try:
        monthly = float(args.get("monthly") or 0)
        lump = float(args.get("lumpsum") or 0)
        years = float(args.get("years") or 0)
        rate = float(args.get("annual_return_pct") or 0)
    except (TypeError, ValueError):
        return {"error": "monthly, lumpsum, years and annual_return_pct must be numbers"}
    if years <= 0 or years > 60 or not (monthly > 0 or lump > 0) or not -50 < rate < 100:
        return {"error": "need years (1-60), a yearly return and a monthly SIP or a lumpsum"}
    n, i = round(years * 12), rate / 100 / 12
    fv_sip = monthly * (((1 + i) ** n - 1) / i * (1 + i) if i else n)
    fv_lump = lump * (1 + rate / 100) ** years
    invested = monthly * n + lump
    total = fv_sip + fv_lump
    return {"monthlySip": _inr(monthly), "lumpsum": _inr(lump), "years": years, "assumedYearlyReturn": f"{rate:g}%",
            "totalInvested": _inr(invested), "estimatedValue": _inr(total), "estimatedGain": _inr(total - invested),
            "note": "Estimate at a constant assumed return, before tax and costs; real returns vary and are not guaranteed."}


def goal(args):
    """Monthly SIP (paid at the start of each month) or lumpsum today needed to
    reach target_amount in `years` at an assumed yearly return."""
    try:
        target = float(args.get("target_amount") or 0)
        years = float(args.get("years") or 0)
        rate = float(args.get("annual_return_pct") or 0)
    except (TypeError, ValueError):
        return {"error": "target_amount, years and annual_return_pct must be numbers"}
    if target <= 0 or years <= 0 or years > 60 or not -50 < rate < 100:
        return {"error": "need a goal amount, years (1-60) and a yearly return"}
    n, i = round(years * 12), rate / 100 / 12
    factor = ((1 + i) ** n - 1) / i * (1 + i) if i else n
    monthly = target / factor
    lump = target / (1 + rate / 100) ** years
    return {"goalAmount": _inr(target), "years": years, "assumedYearlyReturn": f"{rate:g}%",
            "monthlySipNeeded": _inr(monthly), "totalInvestedBySip": _inr(monthly * n), "orLumpsumToday": _inr(lump),
            "note": "Estimate at a constant assumed return, before tax and costs; real returns vary and are not guaranteed."}


_GOAL_RX = re.compile(r"\b(need|want|goal|target|corpus|accumulate|reach|save up|chahiye|chaiye|jaruri|lakshya)\b|चाहिए|लक्ष्य|જોઈએ|લક્ષ્ય", re.I)
_HOW_MUCH_RX = re.compile(r"how much (sip|should i|do i|to invest|monthly|per month|a month)|kitn[aie] (sip|invest|nivesh|paisa)|"
                          r"\bsip\b.{0,20}\b(kitna|how much)|कितनी? (एसआईपी|SIP|निवेश)|કેટલી? (એસઆઈપી|SIP|રોકાણ)", re.I)


def parse_goal(question):
    """'I need 20 lakh in 5 years, how much SIP?' -> [goal args at the asked
    return, or at 8/10/12% when none is given], else None."""
    q = str(question or "").lower()
    if not (_GOAL_RX.search(q) and _HOW_MUCH_RX.search(q)):
        return None
    yrs = re.search(r"(\d+(?:\.\d+)?)\s*(?:years?|yrs?|saal|sal|varsh|वर्ष|साल|વર્ષ)", q)
    pct = re.search(r"(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|pc\b)", q)
    if not yrs:
        return None
    skip = {yrs.start(1)} | ({pct.start(1)} if pct else set())
    amounts = [float(m.group(1).replace(",", "")) * _MULT.get(m.group(2) or "", 1)
               for m in re.finditer(_AMT, q) if m.start(1) not in skip]
    amounts = [v for v in amounts if v >= 10000]
    if not amounts:
        return None
    rates = [float(pct.group(1))] if pct else [8.0, 10.0, 12.0]
    return [{"target_amount": max(amounts), "years": float(yrs.group(1)), "annual_return_pct": r} for r in rates]


_AMT = r"(?:₹|rs\.?|inr|rupees?)?\s*(\d[\d,]*(?:\.\d+)?)\s*(k|thousand|lakhs?|lacs?|l|crores?|cr)?\b"
_MULT = {"k": 1e3, "thousand": 1e3, "l": 1e5, "lakh": 1e5, "lakhs": 1e5, "lac": 1e5, "lacs": 1e5, "crore": 1e7, "crores": 1e7, "cr": 1e7}


def parse_calc(question):
    """'invest ₹10,000 every month for 15 years at 12%' -> sip_calculator args, else None."""
    q = str(question or "").lower()
    yrs = re.search(r"(\d+(?:\.\d+)?)\s*(?:years?|yrs?|saal|varsh|वर्ष|साल|વર્ષ)", q)
    pct = re.search(r"(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|pc\b)", q)
    if not (yrs and pct):
        return None
    amounts = [(m, float(m.group(1).replace(",", "")) * _MULT.get(m.group(2) or "", 1))
               for m in re.finditer(_AMT, q) if m.start() not in (yrs.start(), pct.start())]
    amounts = [(m, v) for m, v in amounts if v >= 100]
    if not amounts:
        return None
    monthly_rx = re.compile(r"(every|each|per|a|/)\s*(month|mo)\b|monthly|\bsip\b|mahina|mahine|महीने|મહિને", re.I)
    args = {"years": float(yrs.group(1)), "annual_return_pct": float(pct.group(1)), "monthly": 0, "lumpsum": 0}
    for m, v in amounts[:2]:
        after = q[m.end():m.end() + 25]
        if monthly_rx.search(after) or (len(amounts) == 1 and monthly_rx.search(q)):
            args["monthly"] = args["monthly"] or v
        else:
            args["lumpsum"] = args["lumpsum"] or v
    return args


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
    if name == "sip_calculator":
        return calculate(args)
    return {"error": f"unknown tool {name}"}


def context(question, info=None, india=True):
    """The ranking this question asks for, as prompt text (or ""). Given to
    the model on every path, so an endpoint without function calling, or a
    model that skips the tool, still answers from real AMFI numbers.
    A 'how much will ₹X a month grow to' question gets the worked-out figure
    the same way: small models get compound-interest maths wrong or skip it."""
    import json
    goals = parse_goal(question)
    if goals:
        outs = [goal(g) for g in goals]
        if all("error" not in o for o in outs):
            if info is not None:
                info.append("goal SIP calculation " + json.dumps(goals[0]["target_amount"]) + f" in {goals[0]['years']:g} years")
            return ("\n\nCALCULATION FOR THIS QUESTION (worked out by the app: the monthly SIP needed for the goal"
                    + ("" if len(outs) == 1 else "; the question gave no return, so it is shown at 8%, 10% and 12% a year, "
                       "say which return suits the time frame (a short goal suits debt/hybrid, i.e. the lower figure)")
                    + "; use these figures exactly and say they assume a constant return and are not guaranteed):\n"
                    + json.dumps(outs, ensure_ascii=False) + "\n")
    calc = parse_calc(question)
    if calc:
        out = calculate(calc)
        if "error" not in out:
            if info is not None:
                info.append("SIP/lumpsum calculation " + json.dumps(calc))
            return ("\n\nCALCULATION FOR THIS QUESTION (worked out by the app; give the estimated value, the amount invested "
                    "and the gain exactly as here, and say it assumes a constant return and is not guaranteed):\n"
                    + json.dumps(out, ensure_ascii=False) + "\n")
    if is_advice(question):
        if info is not None:
            info.append("fund-choice note (no ranking)")
        return ADVICE_NOTE
    rq = parse_rank(question)
    if not rq or not india:  # another country's funds: the AMFI (India) ranking would mislead
        return ""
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
             "return, a calendar year like 2022, or a financial year); for \"which fund is best for me\" with no category, first say "
             "which kind of fund fits and rank only that category (never hand a first investor sector or theme funds). fund_returns = one named scheme's returns, including a "
             "given year. sip_calculator = what a SIP or lumpsum grows to (never do that maths yourself). web_search (when offered) = stocks, IPOs, indices, gold, rates, news, AUM. Use a tool whenever the "
             "answer needs figures; never quote returns from memory. If a tool says data is unavailable, say so plainly and "
             "offer what you can do instead. Answer every question the user asks, even loosely worded ones: work out what "
             "they most likely mean, say how you read it in a few words, and answer.\n")
