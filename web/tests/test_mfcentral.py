"""mfcentral.py against a stand-in MF Central (tests/mock_mfc.py).

Shows that our side follows NJ's reference; it cannot show that the real MF Central
accepts it. For that: python3 mfcentral.py check, then try, on a server it allows.
"""
import contextlib
import io
import json
import os
import sys
import tempfile
import threading
import unittest
from datetime import date
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(WEB), str(WEB / "tests")]
import mfcentral as m  # noqa: E402

try:
    import mock_mfc
except ImportError:
    mock_mfc = None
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

    def start(self, pan="abcde 1234f", mobile="+91 98250-12345", consent=True):
        return m.start(pan, mobile, consent)

    def fails(self, status, fn, *a, **k):
        with self.assertRaises(m.MfcError) as c:
            fn(*a, **k)
        self.assertEqual(c.exception.status, status, c.exception.detail)
        return c.exception

    def test_whole_flow(self):
        s = self.start()
        self.assertEqual(s["sentTo"], "+91 ••••••2345")
        out = m.finish(s["id"], "482 913", wait=0)
        self.assertEqual([(h["isin"], h["invested"], h["value"], h["years"], h["advisor"]) for h in out["holdings"]],
                         [(mock_mfc.A, 100000.0, 135000.0, 5.0, "ARN-0155"), (mock_mfc.B, 80000.0, 100000.0, 2.0, "")])
        self.assertEqual(out["asOf"], "2026-12-31")
        self.fails(410, m.finish, s["id"], "482913")  # used up

    def test_sip_is_the_last_month_only(self):
        self.assertEqual(m.holdings(mock_mfc.DOCUMENT, date(2027, 1, 1))["sip"], 5000)
        self.assertEqual(m.holdings(mock_mfc.DOCUMENT, date(2027, 6, 1))["sip"], 0)

    def test_nothing_is_sent_without_consent_or_valid_details(self):
        self.fails(400, self.start, consent="yes")
        self.fails(400, self.start, pan="ABCDE12345")
        self.fails(400, self.start, mobile="12345")
        self.assertEqual(self.mock.calls, [])

    def test_unknown_investor_and_wrong_otp(self):
        e = self.fails(422, self.start, pan="ZZZZZ9999Z")
        self.assertEqual(e.message, m.NO_MATCH)
        self.assertNotRegex(e.detail, "ZZZZZ9999Z|9825012345")  # goes to the log
        s = self.start()
        for _ in range(m.MAX_TRIES):
            self.assertEqual(self.fails(401, m.finish, s["id"], "000000", wait=0).message, m.WRONG_OTP)
        self.fails(429, m.finish, s["id"], "482913")

    def test_limit_per_person(self):
        for _ in range(m.PER_HOUR):
            self.start()
        self.fails(429, self.start)

    def test_a_late_document_and_a_retry_without_a_new_otp(self):
        s = self.start()
        self.mock.waits = 2
        self.assertEqual(len(m.finish(s["id"], "482913", wait=0)["holdings"]), 2)
        s = self.start()
        self.mock.waits = 3
        self.fails(502, m.finish, s["id"], "482913", wait=0)
        self.assertEqual(len(m.finish(s["id"], "", wait=0)["holdings"]), 2)
        self.assertEqual(self.mock.calls.count("investorconsent"), 2)

    def test_an_expired_token_is_renewed_once(self):
        self.start()
        self.mock.tokens += 1  # the server forgot our token
        self.start()
        self.assertEqual(self.mock.calls[-3:], ["submitcasdetailrequest", "token", "submitcasdetailrequest"])

    def test_unsigned_or_changed_answers_are_refused(self):
        for mode in ("unsigned", "tampered"):
            self.mock.mode = mode
            self.assertIn("could not be verified", self.fails(502, self.start).message)

    def test_signature_rules(self):
        c = m.client()
        jws = m.sign("abc", c.private, "k")
        self.assertTrue(m.verify("abc", jws, c.public))
        none = m.b64u(b'{"alg":"none"}') + "..."
        for payload, sig in (("abd", jws), ("abc", none), ("abc", None), ("abc", "x"), ("abc", jws[:-6] + "AAAAAA")):
            self.assertFalse(m.verify(payload, sig, c.public))

    def test_the_server(self):
        p, port = start_server({"XRAY_SMS_URL": "", "XRAY_DEMO_MOBILE": "", "XRAY_RATE_OTP": "0"})
        try:
            self.assertIn(b'id="mfcForm"', ask(port, "GET", "/")[2])
            self.assertIn(b"XRAY_LOGIN = false", ask(port, "GET", "/js/flavor.js")[2])
            status, _, raw = ask(port, "POST", "/api/mfc/start", {"pan": mock_mfc.PAN, "mobile": mock_mfc.MOBILE, "consent": True})
            self.assertEqual(status, 200, raw)
            status, _, raw = ask(port, "POST", "/api/mfc/verify", {"id": json.loads(raw)["id"], "otp": mock_mfc.OTP})
            self.assertEqual((status, len(json.loads(raw)["holdings"])), (200, 2))
            for f in ("mfcentral.py", "requirements.txt", "keys/private.njl"):
                self.assertEqual(ask(port, "GET", "/" + f)[0], 404)
        finally:
            p.terminate(); p.wait()

    def test_check_command(self):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(m.main(["check"]), 0)
        for name, value in mock_mfc.SETTINGS.items():
            self.assertNotIn(value, out.getvalue(), name)


class NotSetUp(unittest.TestCase):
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
