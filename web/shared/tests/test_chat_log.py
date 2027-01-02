"""Terminal chat logs (jenil 2026-12-16): every chat message is printed with
what was asked, the data and tools used, where the answer came from (SOURCE)
and the answer. Runs server.py with tests/mock_llm.py mode `agent` and reads
the server's stderr."""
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
import chatlog  # noqa: E402


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Unit(unittest.TestCase):
    def test_source_line(self):
        self.assertEqual(chatlog.source_line("model m"), "model m directly (no tools, no web search)")
        self.assertIn("WEB SEARCH", chatlog.source_line("model m", [{"name": "web_search"}]))
        self.assertIn("AMFI fund ranking (tool rank_funds)", chatlog.source_line("model m", [{"name": "rank_funds"}]))
        self.assertIn("NJ records (tools get_sips)", chatlog.source_line("model m", [{"name": "get_sips"}]))

    def test_private_details_are_masked(self):
        self.assertEqual(chatlog.short("my PAN is ABCDE1234F, call 9876543210"), "my PAN is [PAN], call [phone]")


class EndToEnd(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp()
        cls.err = open(os.path.join(cls.tmp, "server.log"), "w+")
        mp, cls.sp = free_port(), free_port()
        cls.procs = [subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "mock_llm.py"), str(mp), "agent"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
        env = {**os.environ, "XRAY_LLM_BASE_URL": f"http://127.0.0.1:{mp}/v1", "XRAY_TOP_WARM": "0", "XRAY_LIVE_DATA": "0",
               "XRAY_SEARCH_PROVIDER": "", "XRAY_CHAT_LOG": "1", "XRAY_TOP_CACHE": os.path.join(cls.tmp, "none.json"),
               "XRAY_NAVALL_URL": "http://127.0.0.1:9/none", "XRAY_MF_API": "http://127.0.0.1:9"}
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "all_apps.py"), "--port", str(cls.sp)], stdin=subprocess.DEVNULL, cwd=WEB, env=env,
                                          stdout=subprocess.DEVNULL, stderr=cls.err))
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

    def post(self, path, body):
        req = urllib.request.Request(f"http://127.0.0.1:{self.sp}{path}", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.read()

    def block(self, question):
        time.sleep(0.3)
        self.err.seek(0)
        text = self.err.read()
        start = text.rfind("│ Question   : " + question)
        self.assertGreater(start, -1, text[-2000:])
        return text[text.rfind("┌─", 0, start):text.find("└─", start)]

    def test_model_answer_names_its_source(self):
        self.post("/api/chat", {"messages": [{"role": "user", "content": "explain expense ratio vs exit load"}]})
        b = self.block("explain expense ratio vs exit load")
        self.assertIn("SOURCE     : model qwen @ 127.0.0.1", b)
        self.assertIn("directly (no tools, no web search)", b)
        self.assertIn("│ Answer", b)

    def test_ranking_tool_is_logged(self):
        self.post("/api/chat", {"messages": [{"role": "user", "content": "highest return in 2023?"}]})
        b = self.block("highest return in 2023?")
        self.assertIn("│ Tool       : rank_funds", b)
        self.assertIn("AMFI fund ranking (tool rank_funds)", b)

    def test_browser_answer_is_logged(self):
        self.post("/api/chatlog", {"chat": "general", "question": "top 5 funds as a chart", "source": "chart drawn in the browser", "answer": "Here's your chart"})
        b = self.block("top 5 funds as a chart")
        self.assertIn("answered in the browser", b)
        self.assertIn("SOURCE     : IN THE BROWSER: chart drawn in the browser", b)

    def test_partner_copilot_is_logged(self):
        self.post("/api/nj/ask", {"role": "partner", "token": "demo-partner", "messages": [{"role": "user", "content": "How is my book doing?"}]})
        b = self.block("How is my book doing?")
        self.assertIn("Partner copilot", b)
        self.assertIn("SOURCE", b)


if __name__ == "__main__":
    unittest.main()
