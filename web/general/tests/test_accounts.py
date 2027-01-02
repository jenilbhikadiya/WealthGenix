"""accounts.py: OTP login and saved scans on the web server (no Spring Boot needed)."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parents[2] / d) for d in ("shared/server", "general")]
import accounts  # noqa: E402

PORTFOLIO = {"name": "Riya", "goal": {"years": 2, "target": 200000},
             "holdings": [{"fund": "Alpha Fund", "value": 100000.0}, {"fund": "Beta Fund", "value": 50000}]}
RESULT = {"analysis": {"score": 54, "grade": "Needs work", "investor": {"name": "Riya"}, "totals": {"value": 150000}},
          "ai": {"source": "offline", "lang": "en"}}


class Accounts(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = accounts.Store(Path(self.tmp.name) / "t.db", "9876543210", "1234", "Demo investor", 30)

    def tearDown(self):
        self.tmp.cleanup()

    def call(self, method, path, body=None, token=None):
        return self.store.handle(method, path, body or {}, "Bearer " + token if token else "")

    def login(self):
        self.assertEqual(self.call("POST", "/api/v1/auth/otp", {"mobile": "+91 98765-43210"})[0], 200)
        status, out = self.call("POST", "/api/v1/auth/verify", {"mobile": "9876543210", "otp": "1234"})
        self.assertEqual(status, 200)
        return out["token"]

    def test_otp_rules(self):
        self.assertEqual(self.call("POST", "/api/v1/auth/otp", {"mobile": "123"})[0], 400)
        self.assertEqual(self.call("POST", "/api/v1/auth/otp", {"mobile": "9000000000"})[0], 403)
        self.assertEqual(self.call("POST", "/api/v1/auth/verify", {"mobile": "9876543210", "otp": "1234"})[0], 410)
        self.call("POST", "/api/v1/auth/otp", {"mobile": "9876543210"})
        for left in (4, 3, 2, 1):
            status, out = self.call("POST", "/api/v1/auth/verify", {"mobile": "9876543210", "otp": "0000"})
            self.assertEqual((status, out["error"]), (401, f"Wrong OTP. {left} attempts left"))
        self.assertEqual(self.call("POST", "/api/v1/auth/verify", {"mobile": "9876543210", "otp": "0000"})[0], 429)

    def test_session(self):
        token = self.login()
        status, out = self.call("GET", "/api/v1/auth/me", token=token)
        self.assertEqual((status, out["user"]["masked"], out["user"]["name"]), (200, "+91 ••••••3210", "Demo investor"))
        self.assertEqual(self.call("GET", "/api/v1/scans")[0], 401)
        self.call("POST", "/api/v1/auth/logout", token=token)
        self.assertEqual(self.call("GET", "/api/v1/auth/me", token=token)[0], 401)

    def test_saved_scans(self):
        token = self.login()
        self.assertIsNone(self.call("POST", "/api/v1/scans/match", {"input": PORTFOLIO}, token)[1]["scan"])
        status, saved = self.call("POST", "/api/v1/scans", {"input": PORTFOLIO, "result": RESULT, "source": "aa"}, token)
        self.assertEqual((status, saved["score"], saved["holdings"], saved["source"], saved["title"]), (200, 54, 2, "aa", "Riya"))
        # Same holdings in another order, typed as text, with another name: same portfolio.
        same = {"name": "Someone", "holdings": [{"value": "50000", "fund": " beta  FUND "}, {"fund": "Alpha Fund", "value": 100000}],
                "goal": {"target": "200000.00", "years": 2}}
        self.assertEqual(self.call("POST", "/api/v1/scans/match", {"input": same}, token)[1]["scan"]["id"], saved["id"])
        again = self.call("POST", "/api/v1/scans", {"input": same, "result": RESULT, "source": "upload"}, token)[1]
        self.assertEqual((again["id"], again["source"]), (saved["id"], "upload"))
        changed = dict(PORTFOLIO, holdings=PORTFOLIO["holdings"][:1])
        self.assertIsNone(self.call("POST", "/api/v1/scans/match", {"input": changed}, token)[1]["scan"])
        self.assertEqual(self.call("POST", "/api/v1/scans", {"input": {"holdings": []}, "result": RESULT}, token)[0], 400)
        self.assertEqual(len(self.call("GET", "/api/v1/scans", token=token)[1]["scans"]), 1)
        full = self.call("GET", "/api/v1/scans/" + saved["id"], token=token)[1]
        self.assertEqual((full["result"], full["input"]["holdings"][0]["value"]), (RESULT, "50000"))
        self.assertIsNotNone(full["openedAt"])
        self.assertEqual(self.call("DELETE", "/api/v1/scans/" + saved["id"], token=token)[0], 200)
        self.assertEqual(self.call("DELETE", "/api/v1/scans/" + saved["id"], token=token)[0], 404)
        self.assertEqual(self.call("GET", "/api/v1/scans", token=token)[1]["scans"], [])

    def test_fingerprint_numbers(self):
        c = accounts.canonical
        self.assertEqual([c(200000.0), c("200000"), c(1.005), c(0.0), c(1e7), c(True)], ["200000", "200000", "1.01", "0", "10000000", "true"])


if __name__ == "__main__":
    unittest.main()
