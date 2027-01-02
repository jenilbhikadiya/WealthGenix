"""Tiny stand-in for api.mfapi.in, for testing the live-data code paths
(growth chart, live returns) without the internet.

    python3 shared/tests/mock_mfapi.py 8091 &
    XRAY_MF_API=http://localhost:8091 python3 general/start.py --port 8090

/NAVAll.txt serves a small AMFI-style list of made-up schemes (for the ranking);
/mf/search?q=... answers with one "Direct Plan - Growth" scheme named after
the query; /mf/<code> serves six years of made-up daily NAVs. The numbers are
synthetic: never use this for screenshots that claim to show real data.
"""
import json
import math
import random
import sys
import urllib.parse
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

NAMES = {}
CATS = {}
# /NAVAll.txt: a small AMFI-style scheme list (made-up fund houses and names,
# test data only) so the "top funds" ranking can be built without the internet.
NAVALL_SCHEMES = [
    ("Equity Scheme - Large Cap Fund", ["Mockwell Large Cap", "Testline Bluechip", "Samplegrove Top 100"]),
    ("Equity Scheme - Flexi Cap Fund", ["Mockwell Flexi Cap", "Testline Flexi Cap", "Samplegrove Flexi Cap"]),
    ("Equity Scheme - Small Cap Fund", ["Mockwell Small Cap", "Testline Small Cap", "Samplegrove Emerging"]),
    ("Equity Scheme - Mid Cap Fund", ["Mockwell Midcap", "Testline Mid Cap"]),
    ("Equity Scheme - ELSS", ["Mockwell Tax Saver", "Testline ELSS"]),
    ("Hybrid Scheme - Aggressive Hybrid Fund", ["Mockwell Equity Hybrid"]),
]


def navall():
    lines = ["Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Net Asset Value;Date", ""]
    code = 900000
    for cat, names in NAVALL_SCHEMES:
        lines += [f"Open Ended Schemes({cat})", ""]
        for n in names:
            code += 1
            NAMES[code], CATS[code] = n + " Fund", cat
            house = n.split()[0] + " Mutual Fund"
            lines += [house, "", f"{code};INF000;-;{n} Fund - Direct Plan - Growth;100.0;{date.today().strftime('%d-%b-%Y')}", ""]
    return "\n".join(lines)


def code_for(q):
    c = 100000 + (sum(ord(ch) * (i + 1) for i, ch in enumerate(q.lower())) % 800000)
    NAMES[c] = q
    return c


def navs(code):
    rnd = random.Random(code)
    mu, sd = rnd.uniform(0.08, 0.18), rnd.uniform(0.12, 0.22)
    today, v, out = date.today(), 10.0, []
    d = today - timedelta(days=6 * 365)
    d = date(today.year - 6, 12, 20) if code >= 900000 else d  # NAVAll schemes: full calendar years from 6 years back
    while d <= today:
        if d.weekday() < 5:
            v *= math.exp(mu / 252 - sd * sd / 504 + sd / math.sqrt(252) * rnd.gauss(0, 1))
            out.append({"date": d.strftime("%d-%m-%Y"), "nav": f"{v:.4f}"})
        d += timedelta(days=1)
    return out[::-1]


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == "/NAVAll.txt":
            data = navall().encode()
            self.send_response(200); self.send_header("Content-Type", "text/plain"); self.send_header("Content-Length", str(len(data))); self.end_headers()
            self.wfile.write(data); return
        if u.path == "/mf/search":
            q = urllib.parse.parse_qs(u.query).get("q", [""])[0]
            body = [{"schemeCode": code_for(q), "schemeName": f"{q} - Direct Plan - Growth"}]
        elif u.path.startswith("/mf/"):
            code = int(u.path.rsplit("/", 1)[1])
            name = NAMES.get(code, f"Scheme {code}")
            body = {"meta": {"scheme_name": f"{name} - Direct Plan - Growth", "fund_house": name.split()[0] + " Mutual Fund",
                             "scheme_category": CATS.get(code, "Equity Scheme - Index Funds")}, "data": navs(code)}
        else:
            self.send_response(404); self.end_headers(); return
        data = json.dumps(body).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8091), H).serve_forever()
