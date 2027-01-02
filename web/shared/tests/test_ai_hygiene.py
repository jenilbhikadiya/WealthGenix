"""Answers from a small, sloppy or slow model never reach the visitor broken.

    cd web && python3 -m unittest discover -s tests

The end-to-end cases start tests/mock_llm.py (a fake OpenAI-compatible model)
and server.py on free ports; no GPU or network needed.
"""
import json
import os
import socket
import subprocess
import sys
import time
import unittest
import urllib.request
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / "shared" / "server"), str(WEB / "general")]
os.environ.setdefault("XRAY_LLM_BASE_URL", "")
import njdata  # noqa: E402
import server  # noqa: E402

DUMB = ("Assistant: **Sure!** Here is the answer.\n\n### Answer\n* A SIP is a *monthly* investment.\n* It is **simple**.\n"
        "A SIP is a monthly investment. A SIP is a monthly investment.\n\n(Question type: GENERAL)<|im_end|>")
CLEAN = "Sure! Here is the answer.\n\nAnswer\n• A SIP is a monthly investment.\n• It is simple."
# The chat keeps a small markdown subset (lists, tables, bold) for js/md.js.
CLEAN_MD = "**Sure!** Here is the answer.\n\n### Answer\n- A SIP is a monthly investment.\n- It is **simple**."
TABLE = ("Top 3 by AUM:\n\n## Largest\n| # | Scheme | AUM |\n|---|---|---|\n| 1 | Alpha Fund | ₹91,200 cr. |\n"
         "| 2 | Beta Fund (Direct) | ₹64,850 cr |\n\n---\n* Check the factsheet.\n+ AUM changes monthly.\n1. First step\n2. Second step")
TABLE_MD = ("Top 3 by AUM:\n\n### Largest\n| # | Scheme | AUM |\n|---|---|---|\n| 1 | Alpha Fund | ₹91,200 cr. |\n"
            "| 2 | Beta Fund (Direct) | ₹64,850 cr |\n\n- Check the factsheet.\n- AUM changes monthly.\n1. First step\n2. Second step")


class Cleaning(unittest.TestCase):
    def test_clean_reply(self):
        self.assertEqual(server.clean_reply(DUMB), CLEAN)
        keep = "Costs are 1.2% vs 0.5%. NAV is ₹10.5 today.\n1. First step\n2. Second step"
        self.assertEqual(server.clean_reply(keep), keep)

    def test_stream_cleaner_matches_for_any_chunking(self):
        for n in (1, 2, 5, 13, 80):
            c = server.StreamCleaner()
            out = "".join(c.feed(DUMB[i:i + n]) for i in range(0, len(DUMB), n)) + c.flush()
            self.assertEqual(out, CLEAN, f"chunks of {n}")

    def test_chat_keeps_lists_tables_and_bold(self):
        self.assertEqual(server.clean_reply(DUMB, md=True), CLEAN_MD)
        self.assertEqual(server.clean_reply(TABLE, md=True), TABLE_MD)

    def test_stream_cleaner_keeps_structure_for_any_chunking(self):
        for text, want in ((DUMB, CLEAN_MD), (TABLE, TABLE_MD)):
            for n in (1, 2, 5, 13, 80):
                c = server.StreamCleaner(md=True)
                out = "".join(c.feed(text[i:i + n]) for i in range(0, len(text), n)) + c.flush()
                self.assertEqual(out, want, f"chunks of {n}")

    def test_strip_think(self):
        self.assertEqual(server.strip_think("<think>plan</think>\n\nHi"), "Hi")
        self.assertEqual(server.strip_think("reasoning only </think> Hi"), "Hi")
        self.assertEqual(server.strip_think("<think>cut off mid thought"), "")

    def test_report_json(self):
        text = ('Sure!\n```json\n{"headline": "**Riya, 54/100**", "insights": "one string", '
                '"actions": ["Cut costs", {"title": "Merge funds", "why": "Overlap."}], "nj_message": ["Talk to NJ"],}\n```')
        ai = server.normalise_xray(server.parse_json(text))
        self.assertEqual(ai["headline"], "Riya, 54/100")
        self.assertNotIn("insights", ai)
        self.assertEqual(ai["nj_message"], "Talk to NJ")
        self.assertEqual(ai["actions"][1], {"title": "Merge funds", "why": "Overlap."})
        with self.assertRaises(ValueError):
            server.normalise_xray({"summary": "no headline"})

    def test_doc_json(self):
        d = server.normalise_doc({"message": "A bank statement.", "needs": "fund names, units", "upload": ["CAS"]})
        self.assertEqual(d["needs"], ["fund names", "units"])


class ToolCalls(unittest.TestCase):
    scope = njdata.resolve_session("partner", "demo-partner")

    def test_text_tool_calls(self):
        for text in ('<tool_call>\n{"name": "get_sips", "arguments": {"client_id": "C1"}}\n</tool_call>',
                     'Let me check.\n```json\n{"name": "get_sips", "arguments": "{\\"client_id\\": \\"C1\\"}"}\n```'):
            calls = server.text_tool_calls(text)
            self.assertEqual(calls[0]["function"]["name"], "get_sips", text)
        self.assertEqual(server.text_tool_calls('Your allocation is {"equity": 80}.'), [])

    def test_tidy_call(self):
        name, args = njdata.tidy_call(self.scope, "get_allocation", '{"clientName": "Meera"}')
        self.assertEqual(name, "get_asset_allocation")
        meera = njdata.find_client_by_name(self.scope, "Meera")["id"]
        self.assertEqual(args, {"client_id": meera})
        self.assertEqual(njdata.tidy_call(self.scope, "get_sips", {}, open_client=meera), ("get_sips", {"client_id": meera}))
        self.assertIn("Use one of", njdata.run_tool(self.scope, "nonsense", {})["error"])


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class EndToEnd(unittest.TestCase):
    """server.py in front of a fake model in each mode."""
    procs = []

    @classmethod
    def start(cls, mode):
        mp, sp = free_port(), free_port()
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "mock_llm.py"), str(mp), mode],
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        env = {**os.environ, "XRAY_LLM_BASE_URL": f"http://127.0.0.1:{mp}/v1", "XRAY_TOP_WARM": "0", "XRAY_LIVE_DATA": "0"}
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
        cls.port = {m: cls.start(m) for m in ("dumb", "think", "reasoning", "hermes", "strict", "error", "md", "ok")}

    @classmethod
    def tearDownClass(cls):
        for p in cls.procs:
            p.terminate()

    def post(self, mode, path, body, raw=False):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port[mode]}{path}", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                data = r.read().decode()
                return r.status, (data if raw else json.loads(data))
        except urllib.error.HTTPError as e:
            return e.code, None

    Q = {"messages": [{"role": "user", "content": "What is a SIP?"}]}

    def test_chat_is_clean_and_never_empty(self):
        for mode in ("dumb", "think", "reasoning", "strict"):
            code, j = self.post(mode, "/api/chat", self.Q)
            self.assertEqual(code, 200, mode)
            self.assertTrue(j["reply"], mode)
            self.assertNotRegex(j["reply"], r"<think>|<\|im_end\|>|Question type|```|^#", mode)
            code, text = self.post(mode, "/api/chat", {**self.Q, "stream": True}, raw=True)
            self.assertEqual(code, 200, mode)
            self.assertTrue(text.strip(), mode)
            self.assertNotRegex(text, r"<think>|<\|im_end\|>|Question type|```|^#", mode)

    def test_chat_answer_keeps_its_table_and_list(self):
        q = {"messages": [{"role": "user", "content": "suggest top 3 schemes in india with largest aum"}]}
        code, j = self.post("md", "/api/chat", q)
        self.assertEqual(code, 200)
        code, text = self.post("md", "/api/chat", {**q, "stream": True}, raw=True)
        self.assertEqual(code, 200)
        for reply in (j["reply"], text):
            lines = reply.split("\n")
            self.assertIn("| # | Scheme | Category | AUM | Source |", lines)
            self.assertIn("|---|---|---|---|---|", lines)
            self.assertEqual(sum(1 for x in lines if x.startswith("| ") and "cr" in x), 3)
            self.assertIn("- A bigger fund isn't always a better one.", lines)
            self.assertIn("### Largest schemes (mock data)", lines)
            self.assertNotIn("---\n-", reply.replace("|---", ""))  # the horizontal rule is dropped
        self.assertEqual(j["reply"], text.strip())

    def test_aum_question_without_web_search_is_answered_honestly(self):
        q = {"messages": [{"role": "user", "content": "suggest top 10 scheme in india with largest aum"}]}
        code, j = self.post("ok", "/api/chat", q)
        self.assertEqual(code, 200)
        self.assertTrue(j["reply"].startswith("LIVE(noaum):"), j["reply"])
        self.assertIn("\n- AMFI's monthly AUM data", j["reply"])

    def test_model_down_is_an_error_the_browser_can_fall_back_on(self):
        self.assertEqual(self.post("error", "/api/chat", self.Q)[0], 502)

    def test_report_from_a_sloppy_model(self):
        code, j = self.post("dumb", "/api/xray", {"analysis": {"investor": {"name": "Riya"}}})
        self.assertEqual(code, 200)
        self.assertEqual(j["ai"]["headline"], "Riya, your score is 54/100")

    def test_partner_copilot_answers_from_data(self):
        body = {"role": "partner", "token": "demo-partner",
                "messages": [{"role": "user", "content": "Which asset classes does Meera invest in?"}]}
        for mode in ("dumb", "hermes"):
            code, j = self.post(mode, "/api/nj/ask", body)
            self.assertEqual(code, 200, mode)
            self.assertTrue(j["reply"].strip(), mode)
            self.assertNotIn("tool_call", j["reply"], mode)
            self.assertNotIn("```", j["reply"], mode)

    def test_partner_copilot_has_no_built_in_answer(self):
        """A failing model gives an error (the chat says the AI server is not
        responding), never a rules-based answer."""
        body = {"role": "partner", "token": "demo-partner",
                "messages": [{"role": "user", "content": "Which asset classes does Meera invest in?"}]}
        code, j = self.post("error", "/api/nj/ask", body)
        self.assertEqual(code, 502)


if __name__ == "__main__":
    unittest.main()
