"""Every chat answer comes from the AI model; there are no built-in answers.

    cd web && python3 -m unittest shared/tests/test_ai_only_chat.py

jenil (2026-12-16): "remove all static answers ... so that in testing we can
know how much our bot is working. If there is an issue in getting an answer,
tell the user the server is not responding." So:
  - with no model configured, /api/chat and /api/nj/ask return an error (503),
    never a reply, and the browser shows "The AI server is not responding";
  - the browser code has no built-in answerers left (General topics, scan
    answers, Hindi/Gujarati chat, ranking tables, foreign-market replies);
  - the server has no rules-based NJ answer writer.
"""
import json
import os
import re
import subprocess
import sys
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path.insert(0, str(WEB / "shared" / "tests"))
from test_ai_hygiene import free_port  # noqa: E402


class NoModelNoAnswer(unittest.TestCase):
    proc = None

    @classmethod
    def setUpClass(cls):
        cls.port = free_port()
        env = {**os.environ, "XRAY_LLM_BASE_URL": "", "XRAY_TOP_WARM": "0", "XRAY_LIVE_DATA": "0"}
        cls.proc = subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "all_apps.py"), "--port", str(cls.port)], stdin=subprocess.DEVNULL, cwd=WEB, env=env,
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(50):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{cls.port}/api/health", timeout=1)
                return
            except OSError:
                time.sleep(0.1)
        raise RuntimeError("server did not start")

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()

    def post(self, path, body):
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            return e.code, json.loads(e.read().decode() or "{}")

    def test_general_chat(self):
        code, j = self.post("/api/chat", {"messages": [{"role": "user", "content": "What is a SIP?"}]})
        self.assertEqual(code, 503)
        self.assertNotIn("reply", j)

    def test_partner_and_ewealth_chats(self):
        for role, token in (("partner", "demo-partner"), ("ewealth", "demo-ewealth-meera")):
            code, j = self.post("/api/nj/ask", {"role": role, "token": token,
                                                "messages": [{"role": "user", "content": "Show my SIPs"}]})
            self.assertEqual(code, 503, role)
            self.assertFalse(j.get("reply"), role)

    def test_browser_offline_flag_is_ignored(self):
        code, j = self.post("/api/nj/ask", {"role": "partner", "token": "demo-partner", "offline": True,
                                            "messages": [{"role": "user", "content": "How is my book doing?"}]})
        self.assertEqual(code, 503)
        self.assertFalse(j.get("reply"))


class NoBuiltInAnswersInCode(unittest.TestCase):
    def read(self, name):
        return (WEB / name).read_text(encoding="utf-8")

    def test_ai_js(self):
        s = self.read("shared/js/ai.js")
        for gone in ("function offlineChat", "function offlineAnswer", "function generalChat", "function generalTopic",
                     "function foreignAnswer", "function rankAnswer", "RANK_TXT", "function localStream"):
            self.assertNotIn(gone, s)

    def test_translated_chat_answers_removed(self):
        s = self.read("shared/js/i18n.js")
        self.assertEqual(re.findall(r'"gen\.([a-z]+)":', s), ["hi"])  # only the greeting is left
        self.assertNotIn("makeChat", s)
        self.assertNotIn("I.NARR.hiChat", s)

    def test_no_built_in_tags(self):
        for name in ("shared/js/chat.js", "partner/js/desk.js", "client/js/app.js", "shared/js/nj-session.js"):
            s = self.read(name)
            self.assertNotIn("Built-in answer", s, name)
            self.assertNotIn("Quick answer", s, name)
            self.assertNotIn("offline: true", s, name)
        self.assertIn("The AI server is not responding right now", self.read("shared/js/chat.js"))
        self.assertIn("The AI server is not responding right now", self.read("partner/js/desk.js"))


if __name__ == "__main__":
    unittest.main()
