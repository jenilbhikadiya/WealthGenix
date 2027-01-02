"""Maximum question length in all 3 chats.

    cd web && python3 -m unittest shared/tests/test_question_limit.py

jenil (2026-12-21): "add some max limit of characters like user should not be
able to enter anything above that limit". The chat boxes stop at 500 characters
(js/charlimit.js, maxlength on #chatInput / #pdChatInput) and the server refuses
a longer question with 413 (XRAY_MAX_QUESTION). Browser check (typing, pasting,
counter): node shared/tests/charlimit-e2e.mjs.
"""
import json
import re
import sys
import unittest
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / "shared" / "tests"), str(WEB / "shared" / "server")]
import server  # noqa: E402
from test_voice import call, start_server  # noqa: E402

LIMIT = 500
CHART = "\n\n(The app has drawn the chart I asked for right under your answer, from this data:\n" + "x: 1\n" * 200 + ")"


class QuestionLimit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.proc, cls.port = start_server({})  # no model: a question that passes the limit gets 503

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()

    def post(self, path, body):
        code, _, raw = call(self.port, path, json.dumps(body).encode())
        return code, json.loads(raw or b"{}")

    def test_general_chat(self):
        code, j = self.post("/api/chat", {"messages": [{"role": "user", "content": "a" * (LIMIT + 1)}]})
        self.assertEqual(code, 413)
        self.assertEqual(j["maxChars"], LIMIT)
        self.assertEqual(self.post("/api/chat", {"messages": [{"role": "user", "content": "a" * LIMIT}]})[0], 503)

    def test_chart_data_is_not_counted(self):
        code, _ = self.post("/api/chat", {"messages": [{"role": "user", "content": "show my SIPs as a chart" + CHART}]})
        self.assertEqual(code, 503)

    def test_only_the_new_question_counts(self):
        msgs = [{"role": "user", "content": "b" * 3000}, {"role": "assistant", "content": "ok"}, {"role": "user", "content": "and?"}]
        self.assertEqual(self.post("/api/chat", {"messages": msgs})[0], 503)

    def test_ewealth_and_partner(self):
        for role, token in (("partner", "demo-partner"), ("ewealth", "demo-ewealth-meera")):
            code, j = self.post("/api/nj/ask", {"role": role, "token": token,
                                                "messages": [{"role": "user", "content": "x" * (LIMIT + 50)}]})
            self.assertEqual(code, 413, role)
            self.assertIn("500 characters", j["error"])


class BoxesStopAtTheLimit(unittest.TestCase):
    def test_both_inputs_have_maxlength(self):
        pages = {"chatInput": ("general", "client"), "pdChatInput": ("partner",)}
        for box, apps in pages.items():
            for app in apps:
                html = server.page_html(app)
                tag = re.search(r'<input id="%s"[^>]*>' % box, html).group(0)
                self.assertIn(f'maxlength="{LIMIT}"', tag, app)
                self.assertLess(html.index('src="js/charlimit.js"'), html.index('src="js/app.js"'), app)

    def test_same_number_everywhere(self):
        js = (WEB / "shared" / "js" / "charlimit.js").read_text(encoding="utf-8")
        self.assertIn(f"const MAX = {LIMIT};", js)
        srv = (WEB / "shared" / "server" / "server.py").read_text(encoding="utf-8")
        self.assertIn(f'"XRAY_MAX_QUESTION", "{LIMIT}"', srv)
        self.assertIn('\\n\\n(The app has drawn the chart', (WEB / "shared" / "js" / "chatcharts.js").read_text(encoding="utf-8"))
        for name in ("shared/js/chat.js", "partner/js/desk.js"):
            src = (WEB / name).read_text(encoding="utf-8")
            self.assertIn("XRayLimit.clip(q)", src, name)  # chips, voice and retries are clipped too
            self.assertIn("XRayLimit.attach(", src, name)
