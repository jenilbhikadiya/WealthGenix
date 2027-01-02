"""Chat answers are as long as the question needs, and never cut off.

    cd web && python3 -m unittest shared/tests/test_answer_length.py

njdata.depth() sorts a question into short / normal / detailed; the prompt's
last line (njdata.length_note) asks for that size and njdata.chat_budget()
gives max_tokens with room to spare. The end-to-end cases use mock_llm.py in
mode `long`, which writes an answer of the asked size and cuts it at max_tokens
like a real model (finish_reason "length"), so a too-small budget shows up as
a missing END-OF-ANSWER.
"""
import json
import os
import sys
import unittest
import urllib.request
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / "shared" / "server"), str(WEB / "general")]
sys.path.insert(0, str(WEB / "shared" / "tests"))
os.environ.setdefault("XRAY_LLM_BASE_URL", "")
import njdata  # noqa: E402
import test_ai_hygiene as hygiene  # noqa: E402

SHORT = ["What is NAV?", "what is a SIP?", "hi", "SIP क्या है?", "How much tax on LTCG?", "ELSS શું છે?"]
NORMAL = ["Is my portfolio diversified?", "Should I keep Zenith Value Fund?", "Which asset classes am I in?"]
DETAILED = ["Explain ELSS vs PPF and which suits a 30 year old", "suggest top 10 schemes in india with largest aum",
            "What is an expense ratio and how does it affect my returns over 10 years?",
            "How do I plan for my child's education in 15 years?", "tell me more", "Brief me on this client",
            "मुझे ELSS और PPF की तुलना समझाइए", "SIP અને FD નો તફાવત સમજાવો",
            "I am 35, earn 1.5 lakh a month, have 10 lakh in FDs and two large cap funds. "
            "What should I change to retire by 55 with enough money?"]


class Depth(unittest.TestCase):
    def test_depth(self):
        for q in SHORT:
            self.assertEqual(njdata.depth(q), "short", q)
        for q in NORMAL:
            self.assertEqual(njdata.depth(q), "normal", q)
        for q in DETAILED:
            self.assertEqual(njdata.depth(q), "detailed", q)

    def test_budget_grows_with_depth_and_for_indian_languages(self):
        s, n, d = (njdata.chat_budget(q) for q in ("What is NAV?", "Is my portfolio diversified?", "Explain ELSS vs PPF"))
        self.assertLess(s, n)
        self.assertLess(n, d)
        self.assertEqual(njdata.chat_budget("Explain ELSS vs PPF", "hi"), 2 * d)

    def test_no_fixed_word_cap_left_in_the_prompt(self):
        self.assertNotIn("about 80 words", njdata.CHAT_FORMAT)
        self.assertNotIn("80 words of prose", (WEB / "shared" / "agent" / "agent.md").read_text(encoding="utf-8"))
        self.assertIn("ANSWER LENGTH", njdata.CHAT_FORMAT)


class LengthEndToEnd(unittest.TestCase):
    """server.py in front of mock_llm.py in mode `long` (same helpers as test_ai_hygiene.EndToEnd)."""
    procs = []
    start = classmethod(hygiene.EndToEnd.start.__func__)
    tearDownClass = classmethod(hygiene.EndToEnd.tearDownClass.__func__)
    post = hygiene.EndToEnd.post

    @classmethod
    def setUpClass(cls):
        cls.port = {"long": cls.start("long")}

    def ask(self, q, lang="en", stream=False):
        code, out = self.post("long", "/api/chat", {"messages": [{"role": "user", "content": q}], "lang": lang, "stream": stream},
                              raw=stream)
        self.assertEqual(code, 200, q)
        return out if stream else out["reply"]

    def test_answer_size_follows_the_question_and_is_never_cut(self):
        for lang in ("en", "hi", "gu"):
            for stream in (False, True):
                sizes = {}
                for q, size in (("What is NAV?", "SHORT"), ("Is a flexi cap fund good for beginners?", "MEDIUM"),
                                ("Explain ELSS vs PPF and which suits a 30 year old", "DETAILED")):
                    text = self.ask(q, lang, stream)
                    self.assertTrue(text.startswith(f"LONG({size})"), (lang, stream, q, text[:60]))
                    self.assertIn("END-OF-ANSWER", text, (lang, stream, q))
                    self.assertNotIn("ANSWER LENGTH", text)
                    sizes[size] = len(text.split())
                self.assertLess(sizes["SHORT"], sizes["MEDIUM"])
                self.assertLess(sizes["MEDIUM"], sizes["DETAILED"])
                self.assertGreater(sizes["DETAILED"], 300)

    def test_copilots_also_answer_in_full(self):
        for body in ({"role": "partner", "token": "demo-partner"}, {"role": "ewealth", "token": "demo-ewealth-meera"}):
            body = {**body, "messages": [{"role": "user", "content": "Explain the asset allocation in detail and what to change"}]}
            code, j = self.post("long", "/api/nj/ask", body)
            self.assertEqual(code, 200, body["role"])
            self.assertTrue((j.get("reply") or "").startswith("LONG(DETAILED)"), (body["role"], j))
            self.assertIn("END-OF-ANSWER", j["reply"], body["role"])


if __name__ == "__main__":
    unittest.main()
