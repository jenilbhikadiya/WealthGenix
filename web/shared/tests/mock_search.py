"""Fake SearXNG for testing web search without network access.

    python3 shared/tests/mock_search.py PORT LOGFILE

GET /search?q=...&format=json  -> three results that link back to /page/N here
GET /page/N                    -> an HTML page with an IPO table
Every request (path, query and headers, plus any body) is appended to LOGFILE
as one JSON line, so tests can prove what left the server.
"""
import json, sys, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
PORT, LOG = int(sys.argv[1]), sys.argv[2]
PAGE = """<html><head><title>Top IPOs 2026</title><script>var x=1</script></head><body><nav>menu</nav>
<h1>Top 10 IPOs of 2026 by gain (mock)</h1><table><tr><th>Company</th><th>Issue price</th><th>Current</th><th>Gain</th></tr>
<tr><td>Mockchem Industries</td><td>100</td><td>296</td><td>196%</td></tr>
<tr><td>Testline Power</td><td>250</td><td>610</td><td>144%</td></tr></table><footer>footer</footer></body></html>"""

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        with open(LOG, "a") as f:
            f.write(json.dumps({"path": u.path, "query": urllib.parse.parse_qs(u.query), "headers": dict(self.headers)}) + "\n")
        if u.path == "/search":
            base = f"http://127.0.0.1:{PORT}"
            res = [{"title": f"Mock result {i}: top IPOs of 2026", "url": f"{base}/page/{i}",
                    "content": f"Snippet {i}: Mockchem Industries IPO gained 196% over its issue price in 2026.", "publishedDate": "2026-12-12"}
                   for i in (1, 2, 3)]
            raw = json.dumps({"results": res}).encode(); ctype = "application/json"
        elif u.path.startswith("/page/"):
            raw = PAGE.encode(); ctype = "text/html; charset=utf-8"
        else:
            self.send_response(404); self.end_headers(); return
        self.send_response(200); self.send_header("Content-Type", ctype); self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)
    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        with open(LOG, "a") as f:
            f.write(json.dumps({"path": self.path, "body": self.rfile.read(n).decode("utf-8", "replace"), "headers": dict(self.headers)}) + "\n")
        self.send_response(404); self.end_headers()
ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
