"""Current mutual fund data for NJ WealthGenix.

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
import threading
import time
import urllib.parse
import urllib.request
import zlib
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from pathlib import Path

MF_API = os.environ.get("XRAY_MF_API", "https://api.mfapi.in").rstrip("/")
TTL = float(os.environ.get("XRAY_DATA_TTL", str(6 * 3600)))
TIMEOUT = float(os.environ.get("XRAY_DATA_TIMEOUT", "15"))

SOURCE_AMFI = {"name": "AMFI daily NAV (via mfapi.in)", "url": "https://www.amfiindia.com/net-asset-value"}

# Feed answers by URL, newest use last: (time, compressed body). Compressed, and
# capped, because one scheme's NAV history is about 1 MB once parsed.
_cache = OrderedDict()
CACHE_MAX = 400
STALE_OK = 7 * 86400  # an older answer is better than making the visitor wait for the feed
_cache_lock = threading.Lock()
_busy = {}            # url -> lock, so many visitors asking at once make one request


def _fetch(url, keep=True):
    req = urllib.request.Request(url, headers={"User-Agent": "nj-wealth-xray/1.0"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        raw = r.read()
    data = json.loads(raw)
    if keep:
        with _cache_lock:
            _cache[url] = (time.time(), zlib.compress(raw, 3))
            _cache.move_to_end(url)
            while len(_cache) > CACHE_MAX:
                _cache.popitem(last=False)
    return data


def _cached(url, max_age):
    with _cache_lock:
        hit = _cache.get(url)
        if not hit or time.time() - hit[0] >= max_age:
            return None
        _cache.move_to_end(url)
    return json.loads(zlib.decompress(hit[1]))


def _get(url, keep=True):
    """JSON from the feed, cached for TTL. After that the old answer is still
    served, while a new one is fetched in the background."""
    data = _cached(url, TTL)
    if data is not None:
        return data
    if not keep:
        return _fetch(url, keep=False)
    with _cache_lock:
        lock = _busy.setdefault(url, threading.Lock())
    old = _cached(url, max(TTL, STALE_OK))
    if old is not None:
        if lock.acquire(blocking=False):
            threading.Thread(target=_refresh, args=(url, lock), daemon=True).start()
        return old
    with lock:
        try:
            data = _cached(url, TTL)  # another visitor may have fetched it meanwhile
            return data if data is not None else _fetch(url)
        finally:
            _busy.pop(url, None)


def _refresh(url, lock):
    try:
        _fetch(url)
    except Exception:
        pass  # keep serving the old answer; the next visitor tries again
    finally:
        _busy.pop(url, None)
        lock.release()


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
    """Map AMFI/SEBI scheme category text to the scan category set."""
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


def scheme(code, keep=True):
    """NAV, returns and metadata for one AMFI scheme code. keep=False leaves it
    out of the cache (the ranking reads every scheme in India once a day)."""
    url = f"{MF_API}/mf/{int(code)}"
    raw = _get(url) if keep else _get(url, keep=False)
    meta = raw.get("meta", {})
    points, today = [], date.today()
    for p in raw.get("data", []):
        try:
            d = _parse(p["date"])
            if d > today:
                continue  # a mistyped date in the feed ("as of 20 Dec" on 14 Dec) must not become the latest NAV
            points.append((d, float(p["nav"])))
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
    cy, fy = year_returns(points)
    return {
        "code": int(code),
        "name": meta.get("scheme_name"),
        "fundHouse": meta.get("fund_house"),
        "sebiCategory": meta.get("scheme_category"),
        "category": category_of(meta.get("scheme_category")),
        "nj": "nj" in (meta.get("fund_house") or "").lower().split(),
        "nav": last_v,
        "navDate": last_d.isoformat(),
        "stale": age > BEHIND_DAYS,  # a week alone is normal around holidays
        "cagr1": cagr(1),
        "cagr3": cagr(3),
        "cagr5": cagr(5),
        "cy": cy,
        "fy": fy,
        "source": SOURCE_AMFI,
    }


# Direct plans started on 1 Jan 2013, so 2013 is the first full year a
# Direct Plan - Growth NAV series can cover.
FIRST_YEAR = 2013


def _span_return(points, start, end, partial=False):
    """Return (%) from the NAV on or just before `start` to the NAV on or just
    before `end`. None when the scheme did not exist at `start` (its first NAV
    is after it, or the nearest NAV is more than 10 days early, a data hole)."""
    a = _nav_on_or_before(points, start)
    b = _nav_on_or_before(points, end)
    if not a or not b or a[1] <= 0 or (start - a[0]).days > 10 or b[0] <= a[0]:
        return None
    if not partial and (end - b[0]).days > 10:
        return None
    return round((b[1] / a[1] - 1) * 100, 1)


def year_returns(points):
    """Calendar-year returns {"2022": 4.1, ...} (1 Jan to 31 Dec; this year so
    far, to the latest NAV) and financial-year returns keyed by the year the
    FY starts in {"2022": ...} = FY 2022-23 (1 Apr 2022 to 31 Mar 2023)."""
    if not points:
        return {}, {}
    last_d = points[0][0]
    cy, fy = {}, {}
    for y in range(FIRST_YEAR, last_d.year + 1):
        r = _span_return(points, date(y - 1, 12, 31), min(date(y, 12, 31), last_d), partial=y == last_d.year)
        if r is not None:
            cy[str(y)] = r
        if date(y, 3, 31) < last_d:
            r = _span_return(points, date(y, 3, 31), min(date(y + 1, 3, 31), last_d), partial=date(y + 1, 3, 31) > last_d)
            if r is not None:
                fy[str(y)] = r
    return cy, fy


def market(funds, benchmark_query=None):
    """Live data for a list of {id, code?|query?}. Errors are per fund, never fatal."""
    out = {"asOf": None, "funds": {}, "benchmark": None, "errors": {}}
    dates = []

    def one(f):
        try:
            code = f.get("code") or resolve(f["query"])
            if not code:
                raise ValueError("not found")
            return f.get("id", "?"), scheme(code), None
        except Exception as e:  # network, parsing, not found
            return f.get("id", "?"), None, str(e)

    with ThreadPoolExecutor(max_workers=6) as ex:
        for fid, s, err in ex.map(one, funds):
            if err is not None:
                out["errors"][fid] = err
                continue
            out["funds"][fid] = s
            dates.append(s["navDate"])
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


# --------------------------------------------------------------------------
# Growth chart: "your portfolio vs the market". NSE does not publish a free
# index API, so each index line is the AMFI NAV history of an index fund that
# tracks it (index return minus a small expense ratio), the same way the
# Nifty 50 benchmark above is built. Several candidate funds per index: the
# first one whose name matches every word wins.
# --------------------------------------------------------------------------
INDEX_PROXIES = [
    ("nifty50", "Nifty 50", ["UTI Nifty 50 Index Fund", "HDFC Index Fund Nifty 50 Plan", "ICICI Prudential Nifty 50 Index Fund"]),
    ("midcap150", "Nifty Midcap 150", ["Motilal Oswal Nifty Midcap 150 Index Fund", "Nippon India Nifty Midcap 150 Index Fund", "ICICI Prudential Nifty Midcap 150 Index Fund"]),
    ("smallcap250", "Nifty Smallcap 250", ["Motilal Oswal Nifty Smallcap 250 Index Fund", "Nippon India Nifty Smallcap 250 Index Fund"]),
    ("next50", "Nifty Next 50", ["UTI Nifty Next 50 Index Fund", "ICICI Prudential Nifty Next 50 Index Fund"]),
    ("nifty500", "Nifty 500", ["Motilal Oswal Nifty 500 Index Fund", "Motilal Oswal Nifty 500 Fund", "HDFC Nifty 500 Index Fund"]),
]
GROWTH_YEARS = 5


def _resolve_strict(query):
    words = [w for w in re.split(r"\W+", query.lower()) if w and w not in ("fund", "plan", "the")]
    for r in search(query, limit=40):
        n = r["name"].lower()
        if all(w in n for w in words) and "direct" in n and "growth" in n:
            return r["code"], r["name"]
    return None, None


def history(code, years=GROWTH_YEARS):
    """NAV history of one scheme, oldest first: every point of the last 60 days,
    one point a week before that, back `years` years. [[iso date, nav], ...]"""
    raw = _get(f"{MF_API}/mf/{int(code)}")
    today = date.today()
    pts = []
    for p in raw.get("data", []):
        try:
            d = _parse(p["date"])
            v = float(p["nav"])
        except (KeyError, ValueError):
            continue
        if d <= today and v > 0:
            pts.append((d, v))
    if not pts:
        raise ValueError(f"no NAV history for {code}")
    pts.sort()
    last = pts[-1][0]
    start, recent = last - timedelta(days=round(365.25 * years) + 7), last - timedelta(days=60)
    out, week = [], None
    for i, (d, v) in enumerate(pts):
        if d < start:
            continue
        if d >= recent:
            out.append([d.isoformat(), v])
            continue
        wk = d.isocalendar()[:2]
        nxt = pts[i + 1][0].isocalendar()[:2] if i + 1 < len(pts) else None
        if wk != nxt:  # last trading day of the week
            out.append([d.isoformat(), v])
    return {"name": raw.get("meta", {}).get("scheme_name"), "navDate": last.isoformat(), "points": out}


def warm_market():
    """Fetch what every visitor's page asks for (NJ's schemes, the Nifty 50 and the
    index lines) in the background, so the first visitor doesn't wait for the feed."""
    def run():
        try:
            market([{"id": q, "query": q} for q in ("NJ Flexi Cap Fund", "NJ Balanced Advantage Fund", "NJ ELSS Tax Saver",
                                                    "NJ Arbitrage Fund", "NJ Overnight Fund")], "UTI Nifty 50 Index Fund")
            growth([])
        except Exception:
            pass  # the page asks again itself
    threading.Thread(target=run, daemon=True).start()


def growth(funds):
    """Index lines plus NAV histories for the given {id, code?|query?} holdings.
    Errors are per series, never fatal."""
    out = {"asOf": None, "indices": {}, "funds": {}, "errors": {}, "source": SOURCE_AMFI}
    dates = []
    for key, name, queries in INDEX_PROXIES:
        try:
            override = os.environ.get("XRAY_INDEX_" + key.upper())
            code, proxy = (int(override), None) if override else (None, None)
            for q in ([] if code else queries):
                code, proxy = _resolve_strict(q)
                if code:
                    break
            if not code:
                raise ValueError("no index fund found")
            h = history(code)
            out["indices"][key] = {"name": name, "proxy": proxy or h["name"], "points": h["points"]}
            dates.append(h["navDate"])
        except Exception as e:
            out["errors"][key] = str(e)
    for f in funds:
        try:
            code = f.get("code") or resolve(f["query"])
            if not code:
                raise ValueError("not found")
            out["funds"][f["id"]] = history(code)["points"]
        except Exception as e:
            out["errors"][f.get("id", "?")] = str(e)
    out["asOf"] = max(dates) if dates else None
    return out


# --------------------------------------------------------------------------
# Market-wide ranking: "top 10 mutual funds in India by 1-year return".
# The scheme list and SEBI categories come from AMFI's daily NAVAll.txt (every
# open-ended scheme in India). Returns come from each scheme's AMFI NAV
# history via mfapi.in. Only Direct Plan - Growth options are ranked, one per
# scheme. The table is built in the background, cached in memory and on disk
# (XRAY_TOP_CACHE, refreshed daily), so answers are instant once warm.
# --------------------------------------------------------------------------

NAVALL_URL = os.environ.get("XRAY_NAVALL_URL", "https://portal.amfiindia.com/spages/NAVAll.txt")
TOP_CACHE = Path(os.environ.get("XRAY_TOP_CACHE", str(Path(__file__).resolve().parents[2] / ".cache" / "market-returns.json")))
TOP_WORKERS = int(os.environ.get("XRAY_TOP_WORKERS", "8"))
SOURCE_NAVALL = {"name": "AMFI NAVAll (all open-ended schemes)", "url": "https://www.amfiindia.com/net-asset-value/nav-download"}

# Client category name -> patterns, one of which must be in AMFI's category header.
# "- mid cap" is not "Large & Mid Cap"; gold and silver ETFs are not index funds.
CATEGORY_KEYS = {
    "Large Cap": ["large cap fund"], "Mid Cap": ["- mid cap fund"], "Small Cap": ["small cap fund"],
    "Flexi Cap": ["flexi cap"], "Multi Cap": ["multi cap"], "Large & Mid Cap": ["large & mid cap"],
    "Focused": ["focused fund"], "Value": ["value fund", "contra fund"], "ELSS": ["elss"],
    "Thematic": ["equity schemes? - (sectoral|thematic)"], "Index": ["index fund", "(equity|debt|other) +etf"], "Nifty 50": ["index fund"],
    "Balanced Advantage": ["balanced advantage", "dynamic asset allocation"], "Aggressive Hybrid": ["aggressive hybrid"],
    "Multi Asset": ["multi asset"], "Arbitrage": ["arbitrage"], "Corporate Bond": ["corporate bond"],
    "Gilt": ["gilt"], "Overnight": ["overnight"], "Liquid": ["liquid fund"],
}
# Index funds that track the Nifty 50 itself ("SBI Nifty Index Fund", "Nifty 50 Plan"), not
# Nifty 50 Equal Weight or Next 50, and not the ELSS one with its 3-year lock-in. A return
# ranking of all index funds is led by single sectors and countries, no core for a plan.
NIFTY50_NAME = re.compile(r"^(?!.*elss).*\bnifty\s*(50\s*)?(index\b|plan\b|fund\b|$)", re.I)
# Ranked when no category is asked for: active equity and hybrid funds.
DEFAULT_GROUPS = ("equity scheme", "hybrid scheme")
DEFAULT_SKIP = ("arbitrage", "conservative hybrid", "equity savings")

CACHE_VERSION = 3  # 2: rows carry calendar-year (cy) and financial-year (fy) returns; 3: see BEHIND_DAYS
# A scheme is left out of the ranking when its last NAV is this many days older
# than the newest one in the feed (merged or closed). It is compared with the
# feed, not with today: over long holidays, or when the feed lags, every equity
# fund is more than a week old, and the ranking used to come out empty.
BEHIND_DAYS = 15
MIN_SHARE = 0.6  # with fewer schemes than this read, "the top fund in India" would be a guess
_top = {"rows": [], "asOf": None, "built": None, "state": "idle", "done": 0, "total": 0, "error": None}
_top_lock = threading.Lock()


def _get_text(url):
    req = urllib.request.Request(url, headers={"User-Agent": "nj-wealth-xray/1.0"})
    with urllib.request.urlopen(req, timeout=max(TIMEOUT, 30)) as r:
        return r.read().decode("utf-8", "replace")


def _twice(read):
    """One more try after a dropped connection; a few, further apart, when the
    feed says we ask too fast (HTTP 429)."""
    for wait in (1, 4, 10):
        try:
            return read()
        except OSError as e:  # includes URLError, HTTPError and timeouts
            busy = getattr(e, "code", None) == 429
            time.sleep(wait if busy else 1)
            if not busy:
                break
    return read()


def parse_navall(text):
    """Direct Plan - Growth rows from AMFI NAVAll.txt, one per scheme name.
    Handles both the classic layout (plan and option inside the name) and the
    newer one with separate Plan / Option columns."""
    rows, seen, cat, amc, cols = [], set(), "", "", None
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.lower().startswith("scheme code"):
            cols = [c.strip().lower() for c in line.split(";")]
            continue
        m = re.match(r"^(open|close|interval)[^(]*\((.+)\)\s*$", line, re.I)
        if m:
            cat = m.group(2).strip() if m.group(1).lower() == "open" else ""
            continue
        if ";" not in line:
            amc = line
            continue
        if not cat or not cols:
            continue
        f = dict(zip(cols, [x.strip() for x in line.split(";")]))
        name = f.get("scheme name", "")
        plan, option = f.get("plan", ""), f.get("option", "")
        full = f"{name} {plan} {option}"
        if not re.search(r"direct", full, re.I) or not re.search(r"growth", full, re.I) or re.search(r"idcw|dividend|bonus|segregat", full, re.I):
            continue
        base = re.split(r"\s+-\s+direct", name, flags=re.I)[0].strip()
        key = base.lower()
        if key in seen:
            continue
        seen.add(key)
        try:
            code = int(f.get("scheme code", ""))
        except ValueError:
            continue
        rows.append({"code": code, "name": base, "amc": amc, "sebiCategory": cat,
                     "nj": "nj" in amc.lower().split()})
    return rows


_isins = {"day": None, "codes": {}}
_isin_lock = threading.Lock()


def isin_codes(isins):
    """{ISIN: AMFI scheme code} from NAVAll.txt (read once a day), so the exact plan
    a person holds is used. Looked up here: no holding is sent anywhere."""
    with _isin_lock:
        if _isins["day"] != date.today().isoformat():
            codes = {}
            for line in _get_text(NAVALL_URL).splitlines():
                code = line.split(";", 1)[0].strip()
                if code.isdigit():
                    for isin in re.findall(r"\bINF[A-Z0-9]{9}\b", line):
                        codes[isin] = int(code)
            _isins.update(day=date.today().isoformat(), codes=codes)
    return {i: _isins["codes"][i] for i in isins if i in _isins["codes"]}


def _in_category(row, cat):
    c = row["sebiCategory"].lower()
    if cat == "Nifty 50" and not NIFTY50_NAME.search(row["name"]):
        return False
    if cat:
        return any(re.search(k, c) for k in CATEGORY_KEYS.get(cat) or [re.escape(cat.lower())])
    return any(g in c for g in DEFAULT_GROUPS) and not any(s in c for s in DEFAULT_SKIP)


def _short_cat(sebi):
    inner = sebi.split(" - ", 1)[-1]
    inner = re.sub(r"dynamic asset allocation or balanced advantage", "Balanced Advantage", inner, flags=re.I)
    inner = re.sub(r"\s*/\s*", "/", inner)
    return re.sub(r"\s*fund$", "", inner, flags=re.I).strip()


def _load_disk(any_day=False):
    """Today's saved ranking; with any_day also an older one, to answer from while
    (or when) today's can't be built."""
    try:
        d = json.loads(TOP_CACHE.read_text(encoding="utf-8"))
        if ((any_day or d.get("built") == date.today().isoformat()) and d.get("rows") and (d.get("asOf") or "") <= date.today().isoformat()
                and d.get("v") == CACHE_VERSION):  # an older cache has no calendar-year returns: rebuild it
            return d  # (a cache built before the future-date fix is rebuilt)
    except Exception:
        pass
    return None


# The apps can run as three processes that share this cache. Only one of them reads
# the 1,300 schemes (mfapi.in answers 429 when asked too fast); the others wait for its file.
TOP_LOCK = TOP_CACHE.with_suffix(".lock")
LOCK_QUIET = 90  # seconds without progress: the process that held it was stopped


def _claim_build():
    """True when this process should build, False once another one has finished today's ranking."""
    while True:
        try:
            TOP_LOCK.parent.mkdir(parents=True, exist_ok=True)
            with TOP_LOCK.open("x"):
                return True
        except FileExistsError:
            pass
        except OSError:
            return True  # a folder we can't write to: nothing is shared
        try:
            if time.time() - TOP_LOCK.stat().st_mtime > LOCK_QUIET:
                TOP_LOCK.unlink()
                continue
        except FileNotFoundError:
            pass
        disk = _load_disk()
        if disk:
            _top.update(disk, state="ready", error=None)
            return False
        time.sleep(2)


def _beat():
    try:
        TOP_LOCK.touch()
    except OSError:
        pass


def build_top(force=False):
    """Fetch the scheme list and every ranked scheme's returns (slow, ~1-3 min)."""
    with _top_lock:
        if _top["state"] == "building":
            return
        if not force:
            disk = _load_disk()
            if disk:
                _top.update(disk, state="ready", error=None)
                return
        _top.update(state="building", done=0, error=None)
    if not _claim_build():
        return
    try:
        failed = []
        catalog = parse_navall(_twice(lambda: _get_text(NAVALL_URL)))
        wanted = [r for r in catalog if any(_in_category(r, c) for c in [None, *CATEGORY_KEYS])]
        _top["total"] = len(wanted)

        def one(r):
            try:
                s = _twice(lambda: scheme(r["code"], keep=False))
                return {**r, "category": _short_cat(r["sebiCategory"]), "navDate": s["navDate"],
                        "cagr1": s["cagr1"], "cagr3": s["cagr3"], "cagr5": s["cagr5"],
                        "cy": s.get("cy") or {}, "fy": s.get("fy") or {}}
            except json.JSONDecodeError:  # an error page instead of data
                failed.append(r["code"])
                return None
            except ValueError:  # no usable NAV history: a brand new scheme
                return None
            except Exception:
                failed.append(r["code"])
                return None
            finally:
                _top["done"] += 1
                if _top["done"] % 20 == 0:
                    _beat()

        with ThreadPoolExecutor(max_workers=TOP_WORKERS) as ex:
            rows = [x for x in ex.map(one, wanted) if x]
        if not rows:
            raise RuntimeError("no scheme returns could be read")
        if len(failed) > (1 - MIN_SHARE) * len(wanted):
            raise RuntimeError(f"only {len(wanted) - len(failed)} of {len(wanted)} schemes could be read")
        last = (date.fromisoformat(max(r["navDate"] for r in rows)) - timedelta(days=BEHIND_DAYS)).isoformat()
        rows = [r for r in rows if r["navDate"] >= last]
        out = {"rows": rows, "asOf": max(r["navDate"] for r in rows), "built": date.today().isoformat(), "v": CACHE_VERSION}
        _top.update(out, state="ready")
        try:
            TOP_CACHE.parent.mkdir(parents=True, exist_ok=True)
            part = TOP_CACHE.with_suffix(".part")
            part.write_text(json.dumps(out), encoding="utf-8")
            part.replace(TOP_CACHE)  # in one step: another app may be reading it
        except OSError:
            pass
    except Exception as e:
        _top.update(state="error" if not _top["rows"] else "ready", error=str(e), failedAt=time.time())
    finally:
        try:
            TOP_LOCK.unlink()
        except OSError:
            pass


def warm_top():
    """Start building the ranking in the background (no-op if fresh, or if the
    last attempt failed less than 5 minutes ago)."""
    if _top["state"] == "building" or (_top["state"] == "ready" and _top.get("built") == date.today().isoformat()):
        return
    if time.time() - _top.get("failedAt", 0) < 300:
        return
    threading.Thread(target=build_top, daemon=True).start()


def _year_label(year, fy, as_of):
    """The exact dates a year ranking covers, for the answer's heading."""
    last = date.fromisoformat(as_of) if as_of else date.today()
    if fy:
        start, end = date(year, 4, 1), date(year + 1, 3, 31)
        name = f"FY {year}-{str(year + 1)[2:]}"
    else:
        start, end = date(year, 1, 1), date(year, 12, 31)
        name = f"calendar year {year}"
    partial = end > last
    return {"name": name, "from": start.isoformat(), "to": (last if partial else end).isoformat(), "partial": partial}


def top(period=3, n=10, category=None, year=None, fy=False, order="best"):
    """Top-n schemes in India by period-year return (1, 3 or 5), or by the
    return in one calendar year (year=2022) or financial year (year=2022,
    fy=True: FY 2022-23). order="worst" lists the lowest returns first."""
    period = period if period in (1, 3, 5) else 3
    n = max(1, min(int(n or 10), 25))
    if _top["state"] != "ready":
        disk = _load_disk() or (_load_disk(any_day=True) if not _top["rows"] else None)
        if disk and disk["built"] == date.today().isoformat():
            _top.update(disk, state="ready")
        elif disk:
            _top.update(rows=disk["rows"], asOf=disk["asOf"], built=disk["built"])  # an earlier day's, until today's is ready
            warm_top()
        elif not _top["rows"]:
            warm_top()
            return {"state": _top["state"], "done": _top["done"], "total": _top["total"], "error": _top["error"]}
    if _top.get("built") != date.today().isoformat():
        warm_top()  # refresh in the background, answer from yesterday's table meanwhile
    out = {"state": "ready", "category": category, "asOf": _top["asOf"], "sources": [SOURCE_NAVALL, SOURCE_AMFI], "order": order}
    if year:
        year, field = int(year), ("fy" if fy else "cy")
        have = sorted({int(y) for r in _top["rows"] for y in (r.get(field) or {})})
        out.update(year=year, fy=bool(fy), period=None, years=[have[0], have[-1]] if have else [],
                   label=_year_label(year, fy, _top["asOf"]))
        if not have or year < have[0] or year > have[-1]:
            # Say exactly why, so the answer can be honest: before Direct plans
            # existed, older than the NAV history, or a year that hasn't started.
            out.update(total=0, list=[], reason=("future" if year > date.today().year else
                                                 "before-direct" if year < FIRST_YEAR else "no-data"))
            return out
        get = lambda r: (r.get(field) or {}).get(str(year))  # noqa: E731
    else:
        key = f"cagr{period}"
        out["period"] = period
        get = lambda r: r.get(key)  # noqa: E731
    pool = [r for r in _top["rows"] if _in_category(r, category) and get(r) is not None]
    pool.sort(key=get, reverse=order != "worst")
    if pool and not year:
        out["asOf"] = max(r["navDate"] for r in pool)  # liquid funds have a NAV on holidays too, equity funds don't
    out.update(total=len(pool), list=[
        {"code": r["code"], "name": r["name"], "amc": r["amc"], "category": r["category"], "ret": get(r),
         "cagr1": r.get("cagr1"), "cagr3": r.get("cagr3"), "cagr5": r.get("cagr5"), "navDate": r.get("navDate")} for r in pool[:n]])
    return out
