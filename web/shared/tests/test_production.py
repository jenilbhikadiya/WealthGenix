"""Production safety of the web server: private files, headers, limits, leads, SMS OTP.

    cd web && python3 -m unittest shared/tests/test_production.py
"""
import gzip
import http.client
import json
import os
import socket
import sys
import tempfile
import threading
import unittest
from datetime import timedelta
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / "shared" / "server"), str(WEB / "general")]
sys.path.insert(0, str(WEB / "shared" / "tests"))
import accounts  # noqa: E402
import webguard  # noqa: E402
from test_voice import start_server  # noqa: E402


def ask(port, method, path, body=None, headers=None):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
    c.request(method, path, body=json.dumps(body) if body is not None else None, headers=headers or {})
    r = c.getresponse()
    out = r.status, dict((k.lower(), v) for k, v in r.getheaders()), r.read()
    c.close()
    return out


class Site(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.leads = Path(cls.tmp.name) / "leads.jsonl"
        env = {"XRAY_DB_FILE": str(Path(cls.tmp.name) / "t.db"), "XRAY_LEADS_FILE": str(cls.leads), "XRAY_RATE_LEAD": "4", "XRAY_RATE_OTP": "3"}
        cls.nj, cls.port = start_server(env)
        cls.user, cls.user_port = start_server({**env, "XRAY_FLAVOR": "user", "XRAY_MFC_ENV": "off"})

    @classmethod
    def tearDownClass(cls):
        for p in (cls.nj, cls.user):
            p.terminate()
            p.wait()
        cls.tmp.cleanup()

    def test_private_files_are_never_served(self):
        targets = ["server.py", "server/server.py", "shared/server/server.py", "start.py", "general/start.py", "accounts.py", "general/accounts.py",
                   "html/faq.html", "README.md", ".gitignore", ".env.example", ".env", "mfc.lock", "mock/nj-book.json", "agent/agent.md",
                   "client/agent/client.md", "tests/mock_llm.py", "scripts/rules-doc.mjs", "data/wealthgenix.db", "leads.jsonl"]
        for t in targets:
            enc = "%" + format(ord(t[0]), "02x") + t[1:]
            for path in ("/" + t, "/" + enc, "/./" + t, "//" + t, "/js/../" + t, "/%2e/" + t, "/js/%2e%2e/" + t, "/js/..%2f" + t, "/js/..%5c" + t):
                for method in ("GET", "HEAD"):
                    self.assertEqual(ask(self.port, method, path)[0], 404, f"{method} {path}")

    def test_no_folder_listings(self):
        for path in ("/js/", "/js", "/assets/", "/tests/", "/vendor/pdfjs/", "/css"):
            self.assertEqual(ask(self.port, "GET", path)[0], 404, path)

    def test_everything_the_page_loads_is_served(self):
        import re
        html = ask(self.port, "GET", "/")[2].decode()
        files = {u for u in re.findall(r'(?:src|href)="([^"#:]+)"', html)} | {"vendor/pdfjs/pdf.min.js", "vendor/pdfjs/pdf.worker.min.js", "robots.txt"}
        self.assertGreater(len(files), 25)
        for f in files:
            for port in (self.port, self.user_port):
                self.assertEqual(ask(port, "GET", "/" + f)[0], 200, f)

    def test_shared_link_has_a_picture(self):
        page = ask(self.user_port, "GET", "/", headers={"Host": "scan.example.in", "X-Forwarded-Proto": "https"})[2].decode()
        self.assertIn('<meta property="og:image" content="https://scan.example.in/assets/brand/share.png" />', page)
        self.assertEqual(ask(self.user_port, "GET", "/assets/brand/share.png")[0], 200)
        self.assertNotIn("<x>", ask(self.user_port, "GET", "/", headers={"Host": 'a"><x>'})[2].decode())

    def test_demo_material_only_in_the_nj_flavor(self):
        self.assertEqual(ask(self.port, "GET", "/samples/sample-cas.pdf")[0], 200)
        self.assertEqual(ask(self.user_port, "GET", "/samples/sample-cas.pdf")[0], 404)
        html = ask(self.user_port, "GET", "/")[2].decode()
        for word in ("Hackathon", "9876543210", "mock portfolio", "Live in this demo"):
            self.assertNotIn(word, ask(self.port, "GET", "/")[2].decode())
        for word in ("Hackathon", "9876543210", "For NJ leadership", "MF Central", "nj-only", "RBI-licensed"):
            self.assertNotIn(word, html)

    def test_headers_gzip_and_304(self):
        status, h, raw = ask(self.port, "GET", "/")
        self.assertEqual(status, 200)
        self.assertIn("script-src 'self' 'sha256-", h["content-security-policy"])
        self.assertEqual((h["x-content-type-options"], h["x-frame-options"]), ("nosniff", "SAMEORIGIN"))
        self.assertNotIn("Python", h.get("server", ""))
        status, h, zipped = ask(self.port, "GET", "/js/i18n.js", headers={"Accept-Encoding": "gzip"})
        plain = (WEB / "shared" / "js" / "i18n.js").read_bytes()
        self.assertEqual((h["content-encoding"], gzip.decompress(zipped)), ("gzip", plain))
        self.assertLess(len(zipped), len(plain) / 2)
        self.assertEqual(ask(self.port, "GET", "/js/i18n.js")[2], plain)
        status, _, body = ask(self.port, "GET", "/js/i18n.js", headers={"If-None-Match": h["etag"]})
        self.assertEqual((status, body), (304, b""))

    def test_leads_are_checked_and_cleaned(self):
        good = {"investor": "  Asha  Mehta ", "phone": "+91 98250 12345", "slot": "Tomorrow", "score": 61, "junk": "x" * 999, "top_actions": ["a"] * 50}
        who = {"X-Forwarded-For": "203.0.113.9"}
        self.assertEqual(ask(self.port, "POST", "/api/lead", {"investor": "A", "phone": "12"}, who)[0], 400)
        self.assertEqual(ask(self.port, "POST", "/api/lead", good, who)[0], 200)
        saved = json.loads(self.leads.read_text(encoding="utf-8").splitlines()[-1])
        self.assertEqual((saved["investor"], saved["phone"], saved["score"], len(saved["top_actions"])), ("Asha Mehta", "9825012345", 61, 10))
        self.assertNotIn("junk", saved)
        codes = [ask(self.port, "POST", "/api/lead", good, who)[0] for _ in range(3)]
        self.assertEqual(codes, [200, 200, 429])
        self.assertEqual(ask(self.port, "POST", "/api/lead", good, {"X-Forwarded-For": "203.0.113.10"})[0], 200)  # someone else

    def test_bad_requests(self):
        self.assertEqual(ask(self.port, "POST", "/api/lead", headers={"Content-Length": "999999999"})[0], 413)
        self.assertEqual(ask(self.port, "POST", "/api/lead", headers={"Content-Length": "-5"})[0], 413)
        with socket.create_connection(("127.0.0.1", self.port), timeout=5) as s:
            s.sendall(b"POST /api/lead HTTP/1.0\r\nContent-Length: abc\r\n\r\n")
            self.assertIn(b"400", s.recv(200))
        self.assertEqual(ask(self.port, "GET", "/api/health")[0], 200)

    def test_otp_limit_is_per_visitor(self):
        body = {"mobile": "9000000001"}
        a, b = {"X-Forwarded-For": "198.51.100.1"}, {"X-Forwarded-For": "198.51.100.2"}
        self.assertEqual([ask(self.port, "POST", "/api/v1/auth/otp", body, a)[0] for _ in range(4)], [403, 403, 403, 429])
        self.assertEqual(ask(self.port, "POST", "/api/v1/auth/otp", body, b)[0], 403)


class SmsLogin(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.sent = []
        self.store = accounts.Store(Path(self.tmp.name) / "t.db", sms=lambda m, o: self.sent.append((m, o)))

    def tearDown(self):
        self.tmp.cleanup()

    def call(self, method, path, body=None, token=None):
        return self.store.handle(method, path, body or {}, "Bearer " + token if token else "")

    def login(self, mobile):
        self.assertEqual(self.call("POST", "/api/v1/auth/otp", {"mobile": mobile})[0], 200)
        return self.call("POST", "/api/v1/auth/verify", {"mobile": mobile, "otp": self.sent[-1][1]})

    def test_any_mobile_gets_its_own_random_otp(self):
        status, out = self.login("9825012345")
        self.assertEqual((status, out["user"]["masked"]), (200, "+91 ••••••2345"))
        self.assertRegex(self.sent[0][1], r"^\d{6}$")
        # the OTP works once, and the demo login is off
        self.assertEqual(self.call("POST", "/api/v1/auth/verify", {"mobile": "9825012345", "otp": self.sent[0][1]})[0], 410)
        self.call("POST", "/api/v1/auth/otp", {"mobile": "9876543210"})
        self.assertEqual(self.call("POST", "/api/v1/auth/verify", {"mobile": "9876543210", "otp": "1234"})[0], 401)

    def test_people_see_only_their_own_scans(self):
        a, b = self.login("9825012345")[1]["token"], self.login("9825054321")[1]["token"]
        scan = {"input": {"holdings": [{"fund": "x", "value": 1}]}, "result": {"analysis": {"score": 50}}}
        sid = self.call("POST", "/api/v1/scans", scan, a)[1]["id"]
        self.assertEqual(self.call("GET", "/api/v1/scans", token=b)[1]["scans"], [])
        self.assertEqual(self.call("GET", "/api/v1/scans/" + sid, token=b)[0], 404)
        self.assertEqual(self.call("DELETE", "/api/v1/scans/" + sid, token=b)[0], 404)

    def test_delete_account(self):
        def login(mobile):
            self.store.handle("POST", "/api/v1/auth/otp", {"mobile": mobile}, "")
            otp = next(o for m, o in reversed(self.sent) if m == mobile)
            return "Bearer " + self.store.handle("POST", "/api/v1/auth/verify", {"mobile": mobile, "otp": otp}, "")[1]["token"]
        gone, stays = login("9825012345"), login("9825054321")
        scan = {"input": {"name": "A", "holdings": [{"fund": "x", "value": 5}]}, "source": "other",
                "result": {"analysis": {"score": 50, "grade": "Fair", "investor": {"name": "A"}, "totals": {"value": 5}}, "ai": {}}}
        for who in (gone, stays):
            self.assertEqual(self.store.handle("POST", "/api/v1/scans", scan, who)[0], 200)
        self.assertEqual(self.store.handle("DELETE", "/api/v1/auth/me", {}, "")[0], 401)
        self.assertEqual(self.store.handle("DELETE", "/api/v1/auth/me", {}, gone)[0], 200)
        self.assertEqual(self.store.handle("GET", "/api/v1/auth/me", {}, gone)[0], 401)
        with self.store.db() as c:  # nothing of theirs is left, and nobody else's is touched
            left = [c.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ("app_user", "app_session", "portfolio_scan")]
        self.assertEqual(left, [1, 1, 1])
        self.assertEqual(len(self.store.handle("GET", "/api/v1/scans", {}, stays)[1]["scans"]), 1)

    def test_sms_limits_and_failure(self):
        self.assertEqual(self.call("POST", "/api/v1/auth/otp", {"mobile": "9825012345"})[0], 200)
        self.assertEqual(self.call("POST", "/api/v1/auth/otp", {"mobile": "9825012345"})[0], 429)  # too soon
        self.store.sent["9825012345"] = [self.store.sent["9825012345"][0] - 100] * accounts.OTP_PER_HOUR
        self.assertIn("hour", self.call("POST", "/api/v1/auth/otp", {"mobile": "9825012345"})[1]["error"])

        def down(*_):
            raise OSError("down")
        self.store.sms = down
        status, out = self.call("POST", "/api/v1/auth/otp", {"mobile": "9825099999"})
        self.assertEqual((status, "down" in out["error"]), (502, False))

    def test_scans_are_deleted_after_30_days(self):
        token = self.login("9825012345")[1]["token"]
        for i, days in enumerate((5, 31)):
            sid = self.call("POST", "/api/v1/scans", {"input": {"holdings": [{"value": i + 1}]}, "result": {}}, token)[1]["id"]
            with self.store.db() as c:
                c.execute("UPDATE portfolio_scan SET created_at = ? WHERE id = ?", (accounts.iso(accounts.now() - timedelta(days=days)), sid))
        self.store.purged = 0
        self.assertEqual(len(self.call("GET", "/api/v1/scans", token=token)[1]["scans"]), 1)

    def test_gateway_request(self):
        got = []

        class H(BaseHTTPRequestHandler):
            def do_POST(self):
                got.append((self.headers["Authorization"], json.loads(self.rfile.read(int(self.headers["Content-Length"])))))
                self.send_response(202)
                self.end_headers()

            def log_message(self, *a):
                pass
        srv = HTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        old = {k: os.environ.get(k) for k in ("XRAY_SMS_URL", "XRAY_SMS_API_KEY")}
        os.environ.update(XRAY_SMS_URL=f"http://127.0.0.1:{srv.server_port}/", XRAY_SMS_API_KEY="k")
        try:
            accounts.send_sms("9825012345", "123456")
        finally:
            for k, v in old.items():
                os.environ.pop(k) if v is None else os.environ.update({k: v})
            srv.shutdown()
            srv.server_close()
        self.assertEqual(got[0][0], "Bearer k")
        self.assertEqual((got[0][1]["mobile"], got[0][1]["otp"], "123456" in got[0][1]["message"]), ("919825012345", "123456", True))


class Paths(unittest.TestCase):
    def test_public_file(self):
        self.assertTrue(webguard.public_file("/js/app.js?v=2"))
        self.assertIsNone(webguard.public_file("/js/app.js/"))
        self.assertIsNone(webguard.public_file("/samples/sample-cas.pdf", ("samples",)))


if __name__ == "__main__":
    unittest.main()
