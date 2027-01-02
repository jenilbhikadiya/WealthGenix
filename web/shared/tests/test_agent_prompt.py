"""The chat gets only the parts of agent.md that the question needs, and every
chat prompt starts with the same text (for prefix caching).

    cd web && python3 -m unittest shared/tests/test_agent_prompt.py
"""
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / "shared" / "server"), str(WEB / "general")]

import agentprompt as ap  # noqa: E402

AGENT = WEB / "shared" / "agent" / "agent.md"
# One line from each topic block, to see which blocks went in.
MARK = {
    "mf": "**SEBI fund categories (equity)**",
    "tax": "**Tax (currently, FY 2026-27)**",
    "fixed": "Bank FDs: DICGC insures up to ₹5 lakh",
    "stocks": "Direct stocks: keep any single stock below",
    "gold": "Gold: a diversifier, often 5 to 15%",
    "portfolio": "Step 2b. PORTFOLIO question",
    "general": "Step 2a. GENERAL question",
    "family": "**Family scan:**",
    "report": '"partner_pitch": "string"',
}


def prompt(questions, scope, kinds=(), lang="en", family=False):
    return ap.core(AGENT) + ap.extras(AGENT, ap.topics(questions, scope, kinds, lang, family))


class Sections(unittest.TestCase):
    def test_every_block_is_tagged_with_known_tags(self):
        known = {"core", "report", "portfolio", "general", "mf", "stocks", "fixed", "gold", "tax", "family", "lang", "hi"}
        for tags, *_ in ap.blocks(AGENT):
            for term in tags.split():
                self.assertTrue(set(term.split("+")) <= known, tags)

    def test_report_gets_the_whole_file_without_markers(self):
        full = ap.full_text(AGENT)
        self.assertNotIn("<!--", full)
        for line in MARK.values():
            self.assertIn(line, full)

    def test_mf_only_portfolio_gets_no_tax_income_stock_or_gold_blocks(self):
        p = prompt(["Is my portfolio diversified?"], "portfolio", ["mf"])
        for k in ("mf", "portfolio"):
            self.assertIn(MARK[k], p, k)
        for k in ("tax", "fixed", "stocks", "gold", "family", "report", "general"):
            self.assertNotIn(MARK[k], p, k)
        self.assertNotIn("checks.fixedIncome.data", p)
        self.assertNotIn("checks.tax.data", p)

    def test_the_question_adds_its_topic(self):
        self.assertIn(MARK["tax"], prompt(["How much tax will I pay if I sell?"], "portfolio", ["mf"]))
        self.assertIn(MARK["fixed"], prompt(["Are my FDs safe?"], "portfolio", ["mf"]))
        p = prompt(["How is LTCG taxed?"], "general")
        self.assertIn(MARK["tax"], p)
        self.assertNotIn(MARK["portfolio"], p)
        self.assertIn(MARK["general"], p)

    def test_holdings_add_their_asset_blocks(self):
        p = prompt(["Is my portfolio diversified?"], "portfolio", ["mf", "fd", "stock", "gold"])
        for k in ("fixed", "stocks", "gold"):
            self.assertIn(MARK[k], p, k)
        self.assertIn(MARK["family"], prompt(["How is my family doing?"], "portfolio", ["mf"], family=True))

    def test_general_question_ignores_holdings(self):
        p = prompt(["What is an expense ratio?"], "general", ["fd", "gold"])
        self.assertIn(MARK["mf"], p)
        self.assertNotIn(MARK["fixed"], p)
        self.assertNotIn(MARK["gold"], p)

    def test_follow_up_keeps_the_topic(self):
        self.assertIn(MARK["tax"], prompt(["How is LTCG taxed?", "and for debt?"], "general"))

    def test_hindi_verb_kar_is_not_tax(self):
        self.assertNotIn("tax", ap.topics(["मैं निवेश कैसे शुरू कर सकता हूँ?"], "general"))

    def test_language_blocks(self):
        self.assertNotIn("## 17. Language", prompt(["What is a SIP?"], "general"))
        self.assertIn("## 17. Language", prompt(["What is a SIP?"], "general", lang="gu"))
        self.assertIn("SIP क्या है?", prompt(["What is a SIP?"], "general", lang="hi"))

    def test_core_is_much_smaller(self):
        self.assertLess(ap.tokens(ap.core(AGENT)), ap.tokens(ap.full_text(AGENT)) * 0.35)
        self.assertNotIn(MARK["report"], ap.core(AGENT))


def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p


class PromptOnTheWire(unittest.TestCase):
    """server.py in front of the fake model, which logs each system prompt."""

    @classmethod
    def setUpClass(cls):
        cls.log = tempfile.NamedTemporaryFile("w+", suffix=".jsonl", delete=False).name
        mp, cls.sp = free_port(), free_port()
        cls.procs = [subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "mock_llm.py"), str(mp), "ok"],
                                      env={**os.environ, "MOCK_LOG": cls.log}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
        env = {**os.environ, "XRAY_LLM_BASE_URL": f"http://127.0.0.1:{mp}/v1", "XRAY_TOP_WARM": "0", "XRAY_LIVE_DATA": "0"}
        env.pop("XRAY_SEARCH_PROVIDER", None)
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "all_apps.py"), "--port", str(cls.sp)], stdin=subprocess.DEVNULL, cwd=WEB, env=env,
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        for _ in range(50):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{cls.sp}/api/health", timeout=1); break
            except OSError:
                time.sleep(0.1)

    @classmethod
    def tearDownClass(cls):
        for p in cls.procs:
            p.terminate()
        os.unlink(cls.log)

    def system_for(self, path, body):
        n = len(Path(self.log).read_text().splitlines())
        req = urllib.request.Request(f"http://127.0.0.1:{self.sp}{path}", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=20) as r:
            self.assertEqual(r.status, 200)
        lines = Path(self.log).read_text().splitlines()[n:]
        self.assertTrue(lines, "the model was not called")
        return json.loads(lines[0])["system"]

    MF_SCAN = {"investor": {"name": "Test Investor"}, "status": "non_nj",
               "holdings": [{"kind": "mf", "name": "Apex Bluechip Fund", "value": 100000}]}

    def test_general_chat_starts_with_the_static_core(self):
        import server
        core = server.chat_core()
        a = self.system_for("/api/chat", {"messages": [{"role": "user", "content": "What is a SIP?"}]})
        b = self.system_for("/api/chat", {"messages": [{"role": "user", "content": "How is LTCG taxed?"}], "lang": "hi"})
        c = self.system_for("/api/chat", {"analysis": self.MF_SCAN, "messages": [{"role": "user", "content": "Is my portfolio diversified?"}]})
        for s in (a, b, c):
            self.assertTrue(s.startswith(core))
            self.assertNotIn("Today's date", core)
        self.assertIn(MARK["tax"], b)
        self.assertNotIn(MARK["tax"], c)
        self.assertNotIn(MARK["fixed"], c)
        self.assertIn(MARK["portfolio"], c)
        self.assertIn("Apex Bluechip Fund", c)

    def test_ewealth_chat_starts_with_the_static_core(self):
        import server
        s = self.system_for("/api/nj/ask", {"role": "ewealth", "token": "demo-ewealth-meera",
                                            "messages": [{"role": "user", "content": "What is a SIP?"}]})
        self.assertTrue(s.startswith(server.chat_core()))
        self.assertIn("E-Wealth mode", s)
        self.assertLess(len(s), len(ap.full_text(AGENT)))


if __name__ == "__main__":
    unittest.main()
