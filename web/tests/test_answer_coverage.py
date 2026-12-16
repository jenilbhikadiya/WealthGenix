"""Answers cover everything the question asked for, in the format asked.

    cd web && python3 -m unittest tests.test_answer_coverage

jenil (2026-12-16): "how many clients do I have and show me their scores in
tabular format" came back as the book summary with no table, and "show bar
graph for riya's bad performance scheme" charted every fund. Three layers:
  - njdata.requirements(): what a question asks for (count, topics, clients
    named, "bad" qualifier, top N, table / list format);
  - the offline rules engine honours them (book table, laggards only,
    multi-part questions answered part by part);
  - with a model: the checklist is the prompt's last line, the server checks
    the answer against it and asks for ONE rewrite when something is missing,
    and thinking is turned on only for multi-part questions (XRAY_LLM_THINKING=auto).
"""
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(WEB))
sys.path.insert(0, str(WEB / "tests"))
os.environ.setdefault("XRAY_LLM_BASE_URL", "")
import njdata  # noqa: E402
from test_ai_hygiene import free_port  # noqa: E402

PARTNER = njdata.resolve_session("partner", "demo-partner-priya")
RIYA = next(c["id"] for c in njdata._clients_in_scope(PARTNER) if c["profile"]["name"].startswith("Riya"))
BOOK_Q = "can you tell me how many clients do I have and show me their scores in tabular format"


def offline(q, client_id=None, scope=PARTNER):
    plan = njdata.route(scope, q, client_id)
    assert plan, q
    return plan, njdata.write_offline(scope, plan, [njdata.run_tool(scope, n, a) for n, a in plan["calls"]])


class Requirements(unittest.TestCase):
    def labels(self, q, names=()):
        return [r["key"] for r in njdata.requirements(q, names)]

    def test_book_question_needs_count_scores_and_a_table(self):
        self.assertEqual(self.labels(BOOK_Q), ["count", "topic", "format"])

    def test_qualifier_top_n_and_list(self):
        self.assertIn("qualifier", self.labels("show bar graph for riyas bad performance scheme pls"))
        self.assertIn("qualifier", self.labels("which funds are underperforming?"))
        self.assertIn("topn", self.labels("show my worst 3 funds as a list"))
        self.assertIn("format", self.labels("list her SIPs"))

    def test_simple_questions_ask_for_little(self):
        for q in ("What is NAV?", "hi", "Brief me on this client", "Is the goal on track?"):
            self.assertLessEqual(len(njdata.requirements(q)), 1, q)

    def test_missing(self):
        self.assertEqual(njdata.missing(BOOK_Q, "| Client | Score |\n|---|---|\n| Riya | 54/100 |\nYou have 7 clients."), [])
        miss = njdata.missing(BOOK_Q, "Your book has 7 clients, average score 84/100.")
        self.assertEqual(len(miss), 1)
        self.assertIn("table", miss[0])
        self.assertTrue(njdata.missing("how many SIPs are stopped?", "Several are stopped."))
        # Hindi / Gujarati answers: topic words aren't checked (they'd be in another script).
        self.assertEqual(njdata.missing("show the SIPs", "एसआईपी की सूची", "hi"), [])

    def test_names_must_appear(self):
        names = njdata.names_in(PARTNER, "compare Riya and Arjun")
        self.assertEqual(len(names), 2)
        self.assertTrue(njdata.missing("compare Riya and Arjun", "Riya's score is 54.", "en", names))

    def test_note_is_the_checklist(self):
        note = njdata.asked_note(BOOK_Q)
        self.assertIn("THIS QUESTION ASKS FOR", note)
        self.assertIn("markdown table", note)
        self.assertEqual(njdata.asked_note("What is NAV?"), "")

    def test_thinking_only_for_multi_part_questions(self):
        self.assertTrue(njdata.wants_thinking(BOOK_Q))
        self.assertTrue(njdata.wants_thinking("compare my funds' returns and cost in a table"))
        for q in ("What is NAV?", "show my SIPs", "Which clients have stopped SIPs?", "Is the goal on track?"):
            self.assertFalse(njdata.wants_thinking(q), q)


class OfflineAnswers(unittest.TestCase):
    def test_book_count_and_score_table(self):
        plan, text = offline(BOOK_Q)
        self.assertEqual(plan["intent"], "book_list")
        self.assertIn("7 clients", text)
        self.assertIn("| Score |", text)
        self.assertIn("Riya Kapoor", text)
        self.assertEqual(njdata.missing(BOOK_Q, text), [])
        rows = [x for x in text.splitlines() if x.startswith("| ") and "/100" in x]
        self.assertEqual(len(rows), 8)  # every client and lead
        scores = [int(x.split("|")[2].strip().split("/")[0]) for x in rows]
        self.assertEqual(scores, sorted(scores))  # lowest first

    def test_plain_overview_unchanged(self):
        plan, text = offline("How is my book doing?")
        self.assertEqual(plan["intent"], "book")
        plan, _ = offline("how many clients do I have")
        self.assertEqual(plan["intent"], "book")

    def test_bad_performance_lists_only_laggards(self):
        plan, text = offline("which of Riya's funds are performing badly?", RIYA)
        self.assertTrue(plan["bad"])
        self.assertIn("3 of Riya's 5 funds trail their benchmark", text)
        self.assertIn("Zenith Value Fund", text)
        self.assertNotIn("Pinnacle Small Cap Fund", text)  # it beats its benchmark
        self.assertLess(text.index("Zenith"), text.index("Horizon"))  # worst first

    def test_returns_without_qualifier_show_every_fund_vs_benchmark(self):
        _, text = offline("how are her funds performing?", RIYA)
        self.assertIn("Pinnacle Small Cap Fund", text)
        self.assertIn("Benchmark", text)

    def test_multi_part_question_answers_each_part(self):
        plan, text = offline("show the SIPs and is the goal on track?", RIYA)
        self.assertEqual(plan["intent"], "multi")
        self.assertIn("Active SIPs", text)
        self.assertIn("Goal 'Home down payment'", text)

    def test_table_format_for_holdings_and_sips(self):
        for q in ("show her holdings in a table", "show the SIPs in a table"):
            _, text = offline(q, RIYA)
            self.assertIn("|---", text, q)

    def test_ewealth_bad_funds(self):
        scope = njdata.resolve_session("ewealth", "demo-ewealth-meera")
        plan, text = offline("which of my funds are doing badly?", None, scope)
        self.assertTrue(plan["bad"])
        self.assertTrue("trail" in text or "None of your funds" in text, text)


class ModelSelfCheck(unittest.TestCase):
    """server.py in front of mock_llm.py mode `partial`: a model that answers only the first part."""
    procs = []

    @classmethod
    def setUpClass(cls):
        cls.log = tempfile.NamedTemporaryFile("w+", suffix=".jsonl", delete=False).name
        mp, cls.sp = free_port(), free_port()
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "tests" / "mock_llm.py"), str(mp), "partial"],
                                          env={**os.environ, "MOCK_LOG": cls.log}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        env = {**os.environ, "XRAY_LLM_BASE_URL": f"http://127.0.0.1:{mp}/v1", "XRAY_TOP_WARM": "0", "XRAY_LIVE_DATA": "0"}
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "server.py"), "--port", str(cls.sp)], cwd=WEB, env=env,
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        for _ in range(50):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{cls.sp}/api/health", timeout=1)
                return
            except OSError:
                time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        for p in cls.procs:
            p.terminate()
        os.unlink(cls.log)

    def post(self, path, body):
        req = urllib.request.Request(f"http://127.0.0.1:{self.sp}{path}", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read())

    def requests(self):
        with open(self.log) as f:
            return [json.loads(x) for x in f if x.strip()]

    def test_partner_answer_is_rewritten_when_the_table_is_missing(self):
        n0 = len(self.requests())
        j = self.post("/api/nj/ask", {"role": "partner", "token": "demo-partner-priya", "messages": [{"role": "user", "content": BOOK_Q}]})
        self.assertTrue(j["reply"].startswith("FIXED"), j)
        self.assertIn("|---", j["reply"])
        reqs = self.requests()[n0:]
        self.assertIn("THIS QUESTION ASKS FOR", reqs[0]["system"])
        self.assertTrue(all((r["ctk"] or {}).get("enable_thinking") is True for r in reqs), reqs)  # multi-part: think first
        self.assertTrue(any("do not mention this check" in r["last"] for r in reqs))

    def test_simple_question_is_not_rewritten_and_does_not_think(self):
        n0 = len(self.requests())
        j = self.post("/api/nj/ask", {"role": "partner", "token": "demo-partner-priya", "messages": [{"role": "user", "content": "How is my book doing?"}]})
        self.assertTrue(j["reply"].startswith("PARTIAL"), j)
        reqs = self.requests()[n0:]
        self.assertFalse(any("do not mention this check" in r["last"] for r in reqs))
        self.assertTrue(all((r["ctk"] or {}).get("enable_thinking") is False for r in reqs), reqs)

    def test_general_chat_is_rewritten_too(self):
        j = self.post("/api/chat", {"messages": [{"role": "user", "content": "how many funds are in a flexi cap index and list their returns in a table"}]})
        self.assertTrue(j["reply"].startswith("FIXED"), j)


if __name__ == "__main__":
    unittest.main()
