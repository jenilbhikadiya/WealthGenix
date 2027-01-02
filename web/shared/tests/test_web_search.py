"""Live web search for general market questions, and the privacy rule that only
the visitor's question ever reaches the search provider.

    cd web && python3 -m unittest shared/tests/test_web_search.py

Runs offline: tests/mock_search.py plays SearXNG and logs every request it
gets, tests/mock_llm.py plays the model.
"""
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / "shared" / "server"), str(WEB / "general")]
import websearch  # noqa: E402

RIYA = {"investor": {"name": "Riya Kapoor", "status": "non_nj"},
        "holdings": [{"name": "Axis Bluechip Fund", "value": 250000}, {"name": "Mirae Asset Large Cap Fund", "value": 180000}],
        "totals": {"value": 430000, "funds": 2}, "score": 54}
IPO_Q = "Top 10 IPO which has given highest return in 2026"


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Rules(unittest.TestCase):
    def test_which_questions_need_the_web(self):
        for q in (IPO_Q, "Sensex today", "best IPOs this year", "current FD rates in India", "gold price today",
                  "2026 में सबसे ज्यादा रिटर्न देने वाले आईपीओ", "latest RBI repo rate"):
            self.assertTrue(websearch.needs_web(q), q)
        for q in ("What is an IPO?", "What is a SIP?", "top 10 mutual funds 2026", "best flexi cap fund",
                  "Should I invest in IPOs?", "how is LTCG taxed"):
            self.assertFalse(websearch.needs_web(q), q)

    def test_fixed_income_and_other_assets_need_the_web(self):
        # jenil 2026-12-14: "suggest me top 10 fixed incomes for current year" got no search.
        for q in ("suggest me top 10 fixed incomes for current year", "best bonds to buy now", "top corporate bonds 2026",
                  "which NCDs are open this month", "senior citizen savings scheme rate", "treasury bill yield", "top REITs in india"):
            self.assertTrue(websearch.needs_web(q), q)
        for q in ("best corporate bond funds 2026", "top gilt funds now", "top 10 large cap funds", "how does a bond work", "what is an FD"):
            self.assertFalse(websearch.needs_web(q), q)
        self.assertEqual(websearch.india_bias("top 10 fixed incomes for current year"),
                         "top 10 fixed incomes for current year India " + str(websearch.date.today().year))

    def test_fund_size_questions_need_the_web(self):
        # jenil 2026-12-14: "suggest top 10 scheme in india with largest aum" got the return ranking.
        for q in ("suggest top 10 scheme in india with largest aum", "top 10 largest mutual funds", "biggest AMCs in India",
                  "funds with the highest AUM", "which flexi cap fund has the largest assets under management"):
            self.assertTrue(websearch.is_aum(q), q)
            self.assertTrue(websearch.needs_web(q), q)
        self.assertTrue(websearch.is_aum("what is AUM"))
        self.assertFalse(websearch.needs_web("what is AUM"))
        for q in ("top 5 large cap funds", "top 10 funds by 3 year return", "best flexi cap fund"):
            self.assertFalse(websearch.is_aum(q), q)

    def test_private_details_are_never_sent(self):
        private = websearch.private_terms(RIYA, scope={})
        self.assertEqual(websearch.safe_query(IPO_Q, private), IPO_Q)
        for q in ("top IPO 2026 for Riya", "IPOs like Axis Bluechip Fund 2026", "my PAN is ABCDE1234F, best IPO 2026",
                  "call me on 9876543210 about IPOs today", "mail riya@example.com top IPOs", "folio 1234567890 ipo 2026",
                  "Meera Nair top IPOs 2026", "IPOs Jenil Bhikadiya likes in 2026", "Mehta Financial Services IPO list 2026",
                  "C2001 IPO 2026", "ARN-000000 IPO list 2026"):
            self.assertIsNone(websearch.safe_query(q, private), q)

    def test_model_cannot_add_words_to_the_query(self):
        private = websearch.private_terms(scope={})
        q = "which IPOs gave the highest return in 2026"
        self.assertEqual(websearch.model_query("top IPOs 2026 India", q, private), "top IPOs 2026 India")
        self.assertEqual(websearch.model_query("IPOs 2026 for Meera Nair", q, private), q)
        self.assertEqual(websearch.model_query("IPOs 2026 with 5 lakh rupees", q, private), q)
        self.assertIsNone(websearch.model_query("anything", "IPOs for Meera Nair 2026", private))

    def test_fetch_page_only_opens_search_results(self):
        self.assertIn("error", websearch.fetch_page("http://169.254.169.254/latest/meta-data", allowed=["https://example.com/a"]))
        self.assertIn("error", websearch.fetch_page("http://127.0.0.1:8080/.env", allowed=[]))

    def test_page_text_keeps_tables(self):
        t = websearch.page_text(b"<html><script>x()</script><table><tr><td>Acme</td><td>196%</td></tr></table></html>")
        self.assertIn("Acme | 196%", t)
        self.assertNotIn("x()", t)


class Live(unittest.TestCase):
    procs = []

    @classmethod
    def start(cls, mode, web=True):
        mp, sp = free_port(), free_port()
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "mock_llm.py"), str(mp), mode],
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        env = {**os.environ, "XRAY_LLM_BASE_URL": f"http://127.0.0.1:{mp}/v1", "XRAY_TOP_WARM": "0", "XRAY_LIVE_DATA": "0", "XRAY_SEARCH_TTL": "0",
               "XRAY_SEARCH_PROVIDER": "searxng" if web else "", "XRAY_SEARCH_URL": f"http://127.0.0.1:{cls.search_port}" if web else ""}
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "all_apps.py"), "--port", str(sp)], stdin=subprocess.DEVNULL, cwd=WEB, env=env,
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        for _ in range(50):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{sp}/api/health", timeout=1)
                return sp
            except OSError:
                time.sleep(0.1)
        raise RuntimeError("server did not start")

    @classmethod
    def setUpClass(cls):
        cls.log = Path(tempfile.mkdtemp()) / "search.jsonl"
        cls.log.touch()
        cls.search_port = free_port()
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "mock_search.py"), str(cls.search_port), str(cls.log)],
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        cls.port = {"ok": cls.start("ok"), "tools": cls.start("tools"), "dumb": cls.start("dumb"), "noweb": cls.start("ok", web=False)}

    @classmethod
    def tearDownClass(cls):
        for p in cls.procs:
            p.terminate()

    def setUp(self):
        self.log.write_text("")

    def sent(self):
        return [json.loads(x) for x in self.log.read_text().splitlines() if x.strip()]

    def queries(self):
        return [r["query"]["q"][0] for r in self.sent() if r.get("path") == "/search"]

    def assert_nothing_private_left(self, private):
        raw = self.log.read_text().lower()
        for term in private:
            self.assertNotIn(term, raw)
        for bit in ("abcde1234f", "430000", "250000", "score", "riya"):
            self.assertNotIn(bit, raw)

    def post(self, mode, path, body, raw=False):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port[mode]}{path}", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                data = r.read().decode()
                return r.status, (data if raw else json.loads(data))
        except urllib.error.HTTPError as e:
            return e.code, None

    def test_general_chat_answers_from_the_web_with_sources(self):
        body = {"analysis": RIYA, "messages": [{"role": "user", "content": IPO_Q}]}
        code, j = self.post("ok", "/api/chat", body)
        self.assertEqual(code, 200)
        self.assertIn("LIVE(web)", j["reply"])
        self.assertIn("Sources (web", j["reply"])
        self.assertTrue(j["web"])
        self.assertEqual(self.queries(), [IPO_Q + " India"])
        self.assert_nothing_private_left(websearch.private_terms(RIYA))
        code, text = self.post("ok", "/api/chat", {**body, "stream": True}, raw=True)
        self.assertEqual(code, 200)
        self.assertIn("LIVE(web)", text)
        self.assertIn("Sources (web", text)

    def test_aum_question_is_searched(self):
        q = "suggest top 10 scheme in india with largest aum"
        code, j = self.post("ok", "/api/chat", {"messages": [{"role": "user", "content": q}]})
        self.assertEqual(code, 200)
        self.assertIn("LIVE(web)", j["reply"])
        self.assertIn(q + " India" if "india" not in q else q, self.queries()[-1:])

    def test_model_id_is_never_shown(self):
        with urllib.request.urlopen(f"http://127.0.0.1:{self.port['ok']}/api/health", timeout=5) as r:
            self.assertEqual(json.loads(r.read())["model"], "NJ AI")
        with urllib.request.urlopen(f"http://127.0.0.1:{self.port['ok']}/js/app.js", timeout=5) as r:
            self.assertEqual(r.headers.get("Cache-Control"), "no-cache")  # a git pull is picked up without a hard refresh

    def test_fixed_income_question_is_searched_in_every_role(self):
        q = "suggest me top 10 fixed incomes for current year"
        code, j = self.post("ok", "/api/chat", {"messages": [{"role": "user", "content": q}]})
        self.assertEqual(code, 200)
        self.assertIn("Sources (web", j["reply"])
        for role, tok in (("partner", "demo-partner"), ("ewealth", "demo-ewealth-meera")):
            code, j = self.post("ok", "/api/nj/ask", {"role": role, "token": tok, "messages": [{"role": "user", "content": q}]})
            self.assertEqual(code, 200, role)
            self.assertIn("Sources (web", j["reply"], role)
        self.assertTrue(all(x.startswith(q) for x in self.queries()), self.queries())

    def test_portfolio_question_is_never_searched(self):
        body = {"analysis": RIYA, "messages": [{"role": "user", "content": "Should I put my money in the best IPOs of 2026?"}]}
        code, j = self.post("ok", "/api/chat", body)
        self.assertEqual(code, 200)
        self.assertEqual(self.sent(), [])
        self.assertNotIn("Sources", j["reply"])

    def test_question_with_a_name_or_pan_is_not_sent(self):
        for q in ("Top IPOs of 2026 for Riya Kapoor", "best IPOs 2026, PAN ABCDE1234F"):
            code, j = self.post("ok", "/api/chat", {"messages": [{"role": "user", "content": q}], "analysis": RIYA})
            self.assertEqual(code, 200, q)
        self.assertEqual(self.sent(), [])

    def test_without_a_search_backend_it_says_no_live_data(self):
        code, j = self.post("noweb", "/api/chat", {"messages": [{"role": "user", "content": IPO_Q}]})
        self.assertEqual(code, 200)
        self.assertIn("LIVE(noweb)", j["reply"])
        self.assertEqual(self.sent(), [])

    def test_non_market_question_is_not_searched(self):
        code, j = self.post("ok", "/api/chat", {"messages": [{"role": "user", "content": "What is a SIP?"}]})
        self.assertEqual(code, 200)
        self.assertEqual(self.sent(), [])

    def test_partner_and_ewealth_get_web_data_but_never_client_data(self):
        private = websearch.private_terms(scope={})
        for role, token in (("partner", "demo-partner"), ("ewealth", "demo-ewealth-meera")):
            for mode in ("tools", "dumb", "ok"):
                self.log.write_text("")
                body = {"role": role, "token": token, "messages": [{"role": "user", "content": IPO_Q}]}
                code, j = self.post(mode, "/api/nj/ask", body)
                self.assertEqual(code, 200, (role, mode))
                self.assertIn("Sources (web", j["reply"], (role, mode))
                qs = self.queries()
                self.assertTrue(qs, (role, mode))
                if mode == "tools":
                    self.assertIn("web_search", [t["name"] for t in j["tools"]])
                    self.assertEqual(len(qs), 2, qs)  # the pre-search and the model's own (rewritten) search
                # The tools-mode mock tries to search "top IPOs 2026 for Meera Nair PAN ...": only the question goes out.
                self.assertTrue(all(q == IPO_Q + " India" for q in qs), qs)
                self.assert_nothing_private_left(private)

    def test_partner_client_question_is_not_searched(self):
        body = {"role": "partner", "token": "demo-partner",
                "messages": [{"role": "user", "content": "Does Meera Nair hold any IPOs bought in 2026?"}]}
        for mode in ("tools", "ok"):
            code, j = self.post(mode, "/api/nj/ask", body)
            self.assertEqual(code, 200, mode)
        self.assertEqual(self.sent(), [])


if __name__ == "__main__":
    unittest.main()
