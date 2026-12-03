"""Current mutual fund data for NJ Wealth X-Ray.

Source: AMFI daily NAVs (published by AMFI, the SEBI-recognised industry body),
read through the free mfapi.in JSON API, which serves the full AMFI NAV
history per scheme. From the NAV history we compute trailing 1-year and
3-year annualised returns (CAGR). The Nifty 50 benchmark is taken from a
Nifty 50 index fund's NAV, which tracks the Nifty 50 TRI minus its small
expense ratio.

Standard library only. Results are cached in memory (default 6 hours).
"""
import json
import os
import re
import time
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta

MF_API = os.environ.get("XRAY_MF_API", "https://api.mfapi.in").rstrip("/")
TTL = float(os.environ.get("XRAY_DATA_TTL", str(6 * 3600)))
TIMEOUT = float(os.environ.get("XRAY_DATA_TIMEOUT", "15"))

SOURCE_AMFI = {"name": "AMFI daily NAV (via mfapi.in)", "url": "https://www.amfiindia.com/net-asset-value"}

_cache = {}


def _get(url):
    hit = _cache.get(url)
    if hit and time.time() - hit[0] < TTL:
        return hit[1]
    req = urllib.request.Request(url, headers={"User-Agent": "nj-wealth-xray/1.0"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        data = json.loads(r.read())
    _cache[url] = (time.time(), data)
    return data


def search(query, limit=12):
    rows = _get(f"{MF_API}/mf/search?q={urllib.parse.quote(query)}") or []
    out = []
    for r in rows:
        name = r.get("schemeName", "")
        if re.search(r"idcw|dividend|bonus|segregated", name, re.I):
            continue
        out.append({"code": int(r["schemeCode"]), "name": name})
    # Direct-growth plans first, then regular growth.
    out.sort(key=lambda r: (0 if re.search(r"direct", r["name"], re.I) else 1, len(r["name"])))
    return out[:limit]


def resolve(query):
    """Best scheme code for a free-text name, preferring Direct Growth."""
    rows = search(query, limit=40)
    words = [w for w in re.split(r"\W+", query.lower()) if w and w not in ("fund", "plan", "the")]
    rows = [r for r in rows if all(w in r["name"].lower() for w in words)] or rows
    for r in rows:
        if re.search(r"direct", r["name"], re.I) and re.search(r"growth", r["name"], re.I):
            return r["code"]
    return rows[0]["code"] if rows else None


def _parse(d):
    return datetime.strptime(d, "%d-%m-%Y").date()


def _nav_on_or_before(points, target):
    for d, v in points:  # newest first
        if d <= target:
            return d, v
    return None


def category_of(sebi_category):
    """Map AMFI/SEBI scheme category text to the X-Ray category set."""
    c = (sebi_category or "").lower()
    table = [
        ("elss", "ELSS"), ("flexi", "Flexi Cap"), ("large & mid", "Flexi Cap"), ("multi cap", "Flexi Cap"),
        ("large cap", "Large Cap"), ("mid cap", "Mid Cap"), ("small cap", "Small Cap"), ("value", "Value"),
        ("contra", "Value"), ("sectoral", "Thematic"), ("thematic", "Thematic"), ("index", "Index"),
        ("etf", "Index"), ("balanced advantage", "Balanced Advantage"), ("dynamic asset", "Balanced Advantage"),
        ("arbitrage", "Arbitrage"), ("overnight", "Overnight"), ("liquid", "Liquid"), ("money market", "Liquid"),
        ("corporate bond", "Corporate Bond"), ("debt", "Corporate Bond"), ("hybrid", "Balanced Advantage"),
        ("equity", "Flexi Cap"),
    ]
    for key, cat in table:
        if key in c:
            return cat
    return "Flexi Cap"


def scheme(code):
    """NAV, returns and metadata for one AMFI scheme code."""
    raw = _get(f"{MF_API}/mf/{int(code)}")
    meta = raw.get("meta", {})
    points = []
    for p in raw.get("data", []):
        try:
            points.append((_parse(p["date"]), float(p["nav"])))
        except (KeyError, ValueError):
            continue
    if not points:
        raise ValueError(f"no NAV history for {code}")
    points.sort(key=lambda x: x[0], reverse=True)
    last_d, last_v = points[0]

    def cagr(years):
        past = _nav_on_or_before(points, last_d - timedelta(days=round(365.25 * years)))
        if not past or past[1] <= 0:
            return None
        span = (last_d - past[0]).days / 365.25
        return round(((last_v / past[1]) ** (1 / span) - 1) * 100, 1) if span > 0.5 else None

    age = (date.today() - last_d).days
    return {
        "code": int(code),
        "name": meta.get("scheme_name"),
        "fundHouse": meta.get("fund_house"),
        "sebiCategory": meta.get("scheme_category"),
        "category": category_of(meta.get("scheme_category")),
        "nj": "nj" in (meta.get("fund_house") or "").lower().split(),
        "nav": last_v,
        "navDate": last_d.isoformat(),
        "stale": age > 7,
        "cagr1": cagr(1),
        "cagr3": cagr(3),
        "cagr5": cagr(5),
        "source": SOURCE_AMFI,
    }


def market(funds, benchmark_query=None):
    """Live data for a list of {id, code?|query?}. Errors are per fund, never fatal."""
    out = {"asOf": None, "funds": {}, "benchmark": None, "errors": {}}
    dates = []
    for f in funds:
        try:
            code = f.get("code") or resolve(f["query"])
            if not code:
                raise ValueError("not found")
            s = scheme(code)
            out["funds"][f["id"]] = s
            dates.append(s["navDate"])
        except Exception as e:  # network, parsing, not found
            out["errors"][f.get("id", "?")] = str(e)
    if benchmark_query:
        try:
            s = scheme(resolve(benchmark_query))
            out["benchmark"] = {"name": "Nifty 50", "cagr3": s["cagr3"], "cagr5": s["cagr5"], "navDate": s["navDate"],
                                "proxy": s["name"],
                                "source": {"name": f"Nifty 50, via {s['name']} NAV (AMFI)",
                                           "url": "https://www.niftyindices.com/indices/equity/broad-based-indices/nifty--50"}}
            dates.append(s["navDate"])
        except Exception as e:
            out["errors"]["benchmark"] = str(e)
    out["asOf"] = max(dates) if dates else None
    return out
