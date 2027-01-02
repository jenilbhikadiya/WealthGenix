"""mfcentral.py against a stand-in MF Central (shared/tests/mock_mfc.py).

Shows that our side follows NJ's reference; it cannot show that the real MF Central
accepts it. For that: python3 shared/server/mfcentral.py check, then try, on a server it allows.
"""
import base64
import contextlib
import http.server
import io
import json
import os
import sys
import tempfile
import threading
import unittest
import unittest.mock
import urllib.parse
from datetime import date
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / d) for d in ("shared/server", "general", "shared/tests")]
import mfcentral as m  # noqa: E402

try:
    import mock_mfc
except ImportError:
    mock_mfc = None
b64 = lambda raw: base64.b64encode(raw).decode()  # noqa: E731
QR = b64(mock_mfc.QR) if mock_mfc else ""
from test_production import ask  # noqa: E402
from test_voice import start_server  # noqa: E402


@unittest.skipIf(mock_mfc is None, "needs the cryptography package")
class MfCentral(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.old, cls.tmp = dict(os.environ), tempfile.TemporaryDirectory()
        m._client = None
        cls.srv = mock_mfc.serve(0, cls.tmp.name)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown(); cls.srv.server_close()
        os.environ.clear(); os.environ.update(cls.old)
        m._client = None
        cls.tmp.cleanup()

    def setUp(self):
        m._asked.clear(); m._pending.clear()
        self.mock = mock_mfc.Mfc
        self.mock.mode, self.mock.waits, self.mock.calls = "ok", 0, []
        self.mock.refs.clear()

    def start(self, pan="abcde 1234f", mobile="+91 98250-12345", consent=True, origin="https://site.example"):
        return m.start(pan, mobile, consent, origin)

    def fails(self, status, fn, *a, **k):
        with self.assertRaises(m.MfcError) as c:
            fn(*a, **k)
        self.assertEqual(c.exception.status, status, c.exception.detail)
        return c.exception

    def test_whole_flow(self):
        s = self.start()
        self.assertNotRegex(s["url"], "ABCDE1234F|9825012345")
        out = m.finish(s["id"], QR, wait=0)
        self.assertEqual([(h["isin"], h["invested"], h["value"], h["years"], h["advisor"]) for h in out["holdings"]],
                         [(mock_mfc.A, 100000.0, 135000.0, 5.0, "ARN-0155"), (mock_mfc.B, 80000.0, 100000.0, 2.0, "")])
        self.assertEqual(out["asOf"], "2026-12-31")
        self.fails(410, m.finish, s["id"], QR)  # used up

    def test_the_address_of_mf_centrals_page(self):
        s = self.start(origin="https://site.example")
        u = urllib.parse.urlparse(s["url"])
        self.assertEqual(u.path, "/api/auth/start")
        self.assertRegex(u.query, r"^data=[0-9a-f]{32}%3A([0-9a-f]{32})+$")
        q = mock_mfc.read_page(u.query)
        self.assertEqual(sorted(q), ["clientRefNo", "email", "mobile", "otpRef", "pan", "pekrn", "redirectUrl", "reqId"])
        self.assertEqual((q["pan"], q["mobile"], q["reqId"]), ("ABCDE1234F", "9825012345", 77))
        self.assertEqual(q["redirectUrl"], "https://site.example/?mfc=" + s["id"])
        self.assertNotEqual(self.start()["url"].split("%3A")[0], s["url"].split("%3A")[0])  # a new IV each time

    def test_where_the_investor_comes_back(self):
        for origin in (None, "", "null", "javascript:alert(1)"):
            self.fails(502, self.start, origin=origin)
        with unittest.mock.patch.dict(os.environ, {"XRAY_MFC_RETURN_URL": "https://nj.example/scan/"}):
            self.assertEqual(m.return_url("https://other.example", "x"), "https://nj.example/scan/?mfc=x")

    def test_dates_are_written_as_mf_central_reads_them(self):
        self.assertEqual(m._mfc_day(date(2027, 1, 2)), "02-Jan-2027")

    def test_sip_is_the_last_month_only(self):
        self.assertEqual(m.holdings(mock_mfc.DOCUMENT, date(2027, 1, 1))["sip"], 5000)
        self.assertEqual(m.holdings(mock_mfc.DOCUMENT, date(2027, 6, 1))["sip"], 0)

    def test_nothing_is_sent_without_consent_or_valid_details(self):
        self.fails(400, self.start, consent="yes")
        self.fails(400, self.start, pan="ABCDE12345")
        self.fails(400, self.start, mobile="12345")
        self.assertEqual(self.mock.calls, [])

    def test_unknown_investor_and_wrong_qr(self):
        e = self.fails(422, self.start, pan="ZZZZZ9999Z")
        self.assertEqual(e.message, m.NO_MATCH)
        self.assertNotRegex(e.detail, "ZZZZZ9999Z|9825012345")  # goes to the log
        s = self.start()
        for bad in ("", None, "???", b64(b"<html>"), "data:image/png;base64,"):
            self.assertIn("image or PDF", self.fails(400, m.finish, s["id"], bad).message)
        self.fails(400, m.finish, s["id"], b64(b"%PDF" + b"0" * m.MAX_QR))
        self.assertEqual(self.mock.calls.count("validateQRCode"), 0)
        for _ in range(m.MAX_TRIES):
            self.assertEqual(self.fails(422, m.finish, s["id"], b64(b"%PDF other"), wait=0).message, m.WRONG_QR)
        self.fails(429, m.finish, s["id"], QR)

    def test_limit_per_person(self):
        for _ in range(m.PER_HOUR):
            self.start()
        self.fails(429, self.start)

    def test_holdings_that_are_not_ready_yet(self):
        s = self.start()
        self.mock.waits = 2
        self.assertEqual(len(m.finish(s["id"], "data:image/png;base64," + QR, wait=0)["holdings"]), 2)
        s = self.start()
        self.mock.waits = 6
        self.assertEqual(self.fails(503, m.finish, s["id"], QR, wait=0).message, m.STILL)
        self.assertEqual(len(m.finish(s["id"], QR, wait=0)["holdings"]), 2)  # the same file later

    def test_an_unknown_layout_logs_its_field_names(self):
        self.mock.mode = "summary"
        e = self.fails(502, m.finish, self.start()["id"], QR, wait=0)
        self.assertIn("{data[{summary{total}}]}", e.detail)

    def test_an_expired_token_is_renewed_once(self):
        self.start()
        self.mock.tokens += 1  # the server forgot our token
        self.start()
        self.assertEqual(self.mock.calls[-3:], ["newCasRequest", "token", "newCasRequest"])

    def test_a_refused_login_is_not_repeated(self):
        with unittest.mock.patch.dict(os.environ, {"XRAY_MFC_PASSWORD": "wrong"}):
            c = m.Client()
            calls = []

            def refuse(path, *_):
                calls.append(path)
                return 401, b'{"error": "invalid_grant", "error_description": "Bad credentials"}'
            c._post = refuse
            self.assertIn("Bad credentials", self.fails(502, c.token).detail)
            self.assertIn("not tried again", self.fails(502, c.token).detail)
        self.assertEqual(calls, ["/oauth/token"])

    def test_unsigned_or_changed_answers_are_refused(self):
        for mode in ("unsigned", "tampered"):
            self.mock.mode = mode
            self.assertIn("could not be verified", self.fails(502, self.start).message)

    def test_an_unsigned_answer_hidden_in_text_is_refused(self):
        raw = json.dumps({"response": json.dumps(mock_mfc.DOCUMENT)}).encode()
        self.fails(502, m.client()._open, "validateQRCode", 200, raw)

    def test_no_access_is_not_blamed_on_the_investor(self):
        raw = json.dumps({"response": json.dumps({"errors": [{"code": "401", "message": "Access Denied !!!"}]})}).encode()
        e = self.fails(502, m.client()._open, "x", 401, raw)
        self.assertIn("not available", e.message)
        self.assertIn("Access Denied", e.detail)

    def test_signature_rules(self):
        c = m.client()
        jws = m.sign("abc", c.private, "k")
        self.assertTrue(m.verify("abc", jws, c.public))
        none = m.b64u(b'{"alg":"none","b64":false}') + "..."
        for payload, sig in (("abd", jws), ("abc", none), ("abc", None), ("abc", "x"), ("abc", jws[:-6] + "AAAAAA")):
            self.assertFalse(m.verify(payload, sig, c.public))

    def test_the_server(self):
        p, port = start_server({"XRAY_MFC_ENV": "on", "XRAY_SMS_URL": "", "XRAY_DEMO_MOBILE": "", "XRAY_RATE_OTP": "0"})
        try:
            self.assertIn(b'id="mfcForm"', ask(port, "GET", "/")[2])
            self.assertIn(b"XRAY_LOGIN = false", ask(port, "GET", "/js/flavor.js")[2])
            status, _, raw = ask(port, "POST", "/api/mfc/start", {"pan": mock_mfc.PAN, "mobile": mock_mfc.MOBILE, "consent": True},
                                 {"Origin": f"http://127.0.0.1:{port}"})
            self.assertEqual(status, 200, raw)
            status, _, raw = ask(port, "POST", "/api/mfc/verify", {"id": json.loads(raw)["id"], "qr": QR})
            self.assertEqual((status, len(json.loads(raw)["holdings"])), (200, 2))
            for f in ("mfcentral.py", "mfc.lock", "requirements.txt", "keys/private.njl"):
                self.assertEqual(ask(port, "GET", "/" + f)[0], 404)
        finally:
            p.terminate(); p.wait()

    def test_check_command(self):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(m.main(["check"]), 0)
        for name, value in mock_mfc.SETTINGS.items():
            self.assertNotIn(value, out.getvalue(), name)


@unittest.skipIf(mock_mfc is None, "needs the cryptography package")
class Lock(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path, self.old = Path(self.tmp.name) / "mfc.lock", dict(os.environ)
        for k in m.REQUIRED + ("XRAY_MFC_ENV",):
            os.environ.pop(k, None)
        self.values = {k: f"value of {k}" for k in m.REQUIRED}
        self.site = {"XRAY_LLM_BASE_URL": "https://ai.example/api", "XRAY_LLM_API_KEY": "k", "XRAY_LLM_MODEL": "a-model",
                     "XRAY_SEARCH_PROVIDER": "tavily", "XRAY_SEARCH_API_KEY": "s"}
        for k in self.site:
            os.environ.pop(k, None)
        self.text = m.lock({m.ENV: self.values, "site": self.site}, "a long test password")
        self.path.write_text(self.text)

    def tearDown(self):
        m._unlocked.clear()
        os.environ.clear(); os.environ.update(self.old)
        self.tmp.cleanup()

    def test_opens_with_the_password_only(self):
        self.assertNotIn("value of", self.text)
        self.assertIsNone(m.unlock(self.text, "a long test passwore"))
        j = json.loads(self.text); j["data"] = "AAAA" + j["data"][4:]
        self.assertIsNone(m.unlock(json.dumps(j), "a long test password"))
        answers = iter(["wrong", "a long test password"])
        with contextlib.redirect_stdout(io.StringIO()):
            m.open_lock(self.path, lambda _: next(answers))
        self.assertEqual(m._env("XRAY_MFC_USERNAME"), "value of XRAY_MFC_USERNAME")
        self.assertNotIn("XRAY_MFC_USERNAME", os.environ)

    def test_three_wrong_passwords_or_enter(self):
        with contextlib.redirect_stdout(io.StringIO()), self.assertRaises(SystemExit):
            m.open_lock(self.path, lambda _: "wrong")
        m.open_lock(self.path, lambda _: "")
        self.assertFalse(m.configured())

    def test_the_ai_server_and_search_come_from_the_lock(self):
        os.environ.update(XRAY_LLM_BASE_URL="https://your-qwen-host.example.com/v1", XRAY_LLM_MODEL="example", XRAY_MFC_ENV="off")
        m.open_lock(self.path, lambda _: "a long test password")
        self.assertEqual({k: os.environ.get(k) for k in self.site}, self.site)
        m.open_lock(self.path, lambda _: self.fail("nothing left to unlock"))

    def test_another_model_on_the_same_server(self):
        os.environ.update(XRAY_LLM_BASE_URL="", XRAY_LLM_MODEL="other")
        m.open_lock(self.path, lambda _: "a long test password")
        self.assertEqual((os.environ["XRAY_LLM_BASE_URL"], os.environ["XRAY_LLM_MODEL"]), ("https://ai.example/api", "other"))

    def test_check_names_the_models_when_ours_is_missing(self):
        class Ai(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                raw = b'{"data": [{"id": "right-model"}]}'
                self.send_response(200); self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)

            def do_POST(self):
                self.send_response(404); self.send_header("Content-Length", "0"); self.end_headers()

            def log_message(self, *a):
                pass
        srv = http.server.HTTPServer(("127.0.0.1", 0), Ai)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        os.environ.update({**self.site, "XRAY_LLM_BASE_URL": f"http://127.0.0.1:{srv.server_port}"})
        import websearch
        with contextlib.redirect_stdout(io.StringIO()) as out, unittest.mock.patch.object(websearch, "PROVIDER", ""):
            m.check_site()
        srv.shutdown(); srv.server_close()
        self.assertRegex(out.getvalue(), "(?s)FAILED  AI server.*HTTP 404.*right-model")

    def test_own_settings_win_over_the_lock(self):
        os.environ.update(XRAY_LLM_BASE_URL="http://mine/v1", XRAY_SEARCH_PROVIDER="searxng")
        m.open_lock(self.path, lambda _: "a long test password")
        self.assertEqual(os.environ["XRAY_LLM_BASE_URL"], "http://mine/v1")
        self.assertNotIn("XRAY_LLM_API_KEY", os.environ)  # never another server's key
        self.assertNotIn("XRAY_SEARCH_API_KEY", os.environ)

    def test_unattended_start(self):
        os.environ["XRAY_MFC_LOCK_PASSWORD"] = "a long test password"
        m.open_lock(self.path)
        self.assertTrue(m.configured())
        self.assertNotIn("XRAY_MFC_LOCK_PASSWORD", os.environ)


class NotSetUp(unittest.TestCase):
    def test_never_the_production_service(self):
        with unittest.mock.patch.dict(os.environ, {"XRAY_MFC_ENV": "prod", "XRAY_MFC_BASE_URL": "", "XRAY_MFC_PAGE_URL": ""}):
            self.assertEqual((m.base_url(), m.page_base()), ("https://uatservices.mfcentral.com", "https://mfc-cas-uat.mfcentral.com"))

    def test_settings_file_fills_only_empty_values(self):
        old = dict(os.environ)
        try:
            os.environ.update(XRAY_MFC_USERNAME="mine", XRAY_MFC_PASSWORD="")
            with tempfile.TemporaryDirectory() as d:
                f = Path(d) / "uat.env"
                f.write_text("# note\nXRAY_MFC_USERNAME=file\nXRAY_MFC_PASSWORD=a=b\nPORT=1\n")
                m.load_settings(f)
            self.assertEqual((os.environ["XRAY_MFC_USERNAME"], os.environ["XRAY_MFC_PASSWORD"]), ("mine", "a=b"))
            self.assertNotEqual(os.environ.get("PORT"), "1")
        finally:
            os.environ.clear(); os.environ.update(old)

    def test_no_mf_central_without_settings(self):
        p, port = start_server({**{k: "" for k in m.REQUIRED}, "XRAY_MFC_ENV": "off", "XRAY_FLAVOR": "user"})
        try:
            self.assertNotIn(b"MF Central", ask(port, "GET", "/")[2])
            self.assertEqual(ask(port, "POST", "/api/mfc/start", {})[0], 503)
        finally:
            p.terminate(); p.wait()


if __name__ == "__main__":
    unittest.main()
