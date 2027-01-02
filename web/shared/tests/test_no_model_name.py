"""Visitors never see which AI model runs underneath (jenil, 2026-12-16).

The site says "NJ's own AI" / "NJ AI" (XRAY_LLM_LABEL); it never says "Qwen",
the model id or the model's maker: not in the page, the Trust section, the
Hindi/Gujarati strings, the chat, the copilots, the report or an error.

    cd web && python3 -m unittest shared/tests/test_no_model_name.py
"""
import json
import os
import re
import socket
import subprocess
import sys
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / "shared" / "server"), str(WEB / "general")]
os.environ.setdefault("XRAY_LLM_BASE_URL", "")
import server  # noqa: E402


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]

LEAK = re.compile(r"(?i)qwen|alibaba|tongyi")
# Everything the browser downloads, plus the prompts the model is told to answer from.
SHIPPED = [f"{app}/{part}" for app in ("general", "client", "partner", "shared") for part in ("index.html", "html", "js", "css", "assets", "agent")]


class StaticFiles(unittest.TestCase):
    def test_no_model_name_in_shipped_files(self):
        hits = []
        for name in SHIPPED:
            p = WEB / name
            if not p.exists():
                continue  # not every app has every part
            for f in ([p] if p.is_file() else sorted(p.rglob("*"))):
                if f.is_file() and f.suffix in (".html", ".js", ".css", ".md", ".svg", ".json", ".txt"):
                    for i, line in enumerate(f.read_text(encoding="utf-8", errors="ignore").split("\n"), 1):
                        if re.search(r"(?i)qwen", line):
                            hits.append(f"{f.relative_to(WEB)}:{i}")
        self.assertEqual(hits, [], "Qwen is named in files the visitor or the model sees")

    def test_trust_section_and_translations_say_njs_own_ai(self):
        page = (WEB / "shared" / "html" / "trust.html").read_text(encoding="utf-8")
        self.assertIn("NJ's self-hosted AI model", page)
        self.assertIn("NJ's own AI model", page)
        i18n = (WEB / "shared" / "js" / "i18n.js").read_text(encoding="utf-8")
        for hi_gu in ("NJ के अपने AI मॉडल", "NJના પોતાના AI મોડલ", "NJ का अपना AI मॉडल", "NJનું પોતાનું AI મોડલ"):
            self.assertIn(hi_gu, i18n)

    def test_prompts_tell_the_model_not_to_name_itself(self):
        for f in ("shared/agent/agent.md", "partner/agent/partner.md"):
            self.assertIn("Never name the underlying model", (WEB / f).read_text(encoding="utf-8"), f)


class Scrubbing(unittest.TestCase):
    def test_model_name_and_maker_become_the_label(self):
        for raw in ("I am Qwen, a large language model created by Alibaba Cloud.",
                    "Model: Qwen2.5-72B-Instruct", "I am **Qwen3**.", "Powered by qwen3-32b and Tongyi Qianwen"):
            for md in (False, True):
                out = server.clean_reply(raw, md=md)
                self.assertNotRegex(out, LEAK, raw)
                self.assertIn(server.LABEL, out)
        self.assertEqual(server.clean_reply("I am Qwen3."), "I am NJ AI.")

    def test_other_models_too_and_shares_stay(self):
        for raw in ("I am Llama 3.3, trained by Meta.", "I'm ChatGPT, developed by OpenAI.", "I am gpt-oss-120b.", "As Gemma-3-27b I can help.",
                    "I am DeepSeek-V3, created by DeepSeek.", "I am Claude, made by Anthropic.", "I am Gemini, built by Google."):
            self.assertNotRegex(server.clean_reply(raw, md=True), r"(?i)llama|gpt|openai|gemma|deepseek|claude|anthropic|gemini|google|\bmeta\b", raw)
        for keep in ("Google and Meta shares rose.", "Pharma funds made by far the most.", "Phillips Carbon is a stock."):
            self.assertEqual(server.clean_reply(keep, md=True), keep)

    def test_other_text_is_untouched(self):
        for keep in ("Alibaba shares fell 3% today.", "A SIP is a monthly investment.", "Costs are 1.2% vs 0.5%."):
            self.assertEqual(server.clean_reply(keep), keep)


class EndToEnd(unittest.TestCase):
    """server.py in front of a fake model that keeps naming itself."""

    @classmethod
    def setUpClass(cls):
        mp, cls.sp = free_port(), free_port()
        cls.procs = [subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "mock_llm.py"), str(mp), "selfname"],
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
        env = {**os.environ, "XRAY_LLM_BASE_URL": f"http://127.0.0.1:{mp}/v1", "XRAY_LLM_MODEL": "Qwen2.5-72B-Instruct",
               "XRAY_TOP_WARM": "0", "XRAY_LIVE_DATA": "0"}
        env.pop("XRAY_LLM_LABEL", None)
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "all_apps.py"), "--port", str(cls.sp)], stdin=subprocess.DEVNULL, cwd=WEB, env=env,
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        for _ in range(50):
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{cls.sp}/api/health", timeout=1)
                return
            except OSError:
                time.sleep(0.1)
        raise RuntimeError("server did not start")

    @classmethod
    def tearDownClass(cls):
        for p in cls.procs:
            p.terminate()

    def call(self, path, body=None):
        req = urllib.request.Request(f"http://127.0.0.1:{self.sp}{path}", method="POST" if body is not None else "GET",
                                     data=json.dumps(body).encode() if body is not None else None,
                                     headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status, r.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()

    def test_rendered_pages_never_name_the_model(self):
        for path in ("/", "/js/i18n.js", "/js/app.js", "/api/health"):
            code, text = self.call(path)
            self.assertEqual(code, 200, path)
            self.assertNotRegex(text, LEAK, path)

    def test_status_shows_the_label(self):
        code, text = self.call("/api/health")
        if '"model"' in text:
            self.assertEqual(json.loads(text).get("model"), "NJ AI")

    def test_chat_report_and_copilots_never_name_the_model(self):
        q = {"messages": [{"role": "user", "content": "Which AI model are you?"}]}
        calls = [("/api/chat", q), ("/api/chat", {**q, "stream": True}),
                 ("/api/xray", {"analysis": {"investor": {"name": "Riya"}}}),
                 ("/api/nj/ask", {"role": "partner", "token": "demo-partner", **q}),
                 ("/api/nj/ask", {"role": "ewealth", "token": "demo-ewealth-meera", **q}),
                 ("/api/chat", {"messages": [{"role": "user", "content": "please fail"}]})]
        for path, body in calls:
            code, text = self.call(path, body)
            self.assertTrue(text.strip(), path)
            self.assertNotRegex(text, LEAK, f"{path} {code}: {text[:200]}")
        code, text = self.call("/api/chat", q)
        self.assertIn("NJ AI", json.loads(text)["reply"])

    def test_the_model_servers_own_error_stays_in_the_terminal(self):
        from http.server import BaseHTTPRequestHandler, HTTPServer
        import threading

        class Refuses(BaseHTTPRequestHandler):
            def do_POST(self):
                self.rfile.read(int(self.headers.get("Content-Length") or 0))
                body = b'{"error": {"message": "The model `secret-model-9b` at http://10.1.2.3:8000 does not exist"}}'
                self.send_response(422)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            do_GET = do_POST

            def log_message(self, *a):
                pass
        bad = HTTPServer(("127.0.0.1", 0), Refuses)
        threading.Thread(target=bad.serve_forever, daemon=True).start()
        port = free_port()
        env = {**os.environ, "XRAY_LLM_BASE_URL": f"http://127.0.0.1:{bad.server_port}/v1", "XRAY_LLM_MODEL": "secret-model-9b", "XRAY_TOP_WARM": "0", "XRAY_LIVE_DATA": "0"}
        p = subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "all_apps.py"), "--port", str(port)], cwd=WEB, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        old, type(self).sp = self.sp, port
        try:
            for _ in range(50):
                try:
                    self.call("/api/health")
                    break
                except OSError:
                    time.sleep(0.1)
            q = {"messages": [{"role": "user", "content": "What is a SIP?"}]}
            for path, body in (("/api/chat", q), ("/api/chat", {**q, "stream": True}), ("/api/xray", {"analysis": {"investor": {"name": "Riya"}}}),
                               ("/api/nj/ask", {"role": "partner", "token": "demo-partner", **q}),
                               ("/api/nj/ask", {"role": "ewealth", "token": "demo-ewealth-meera", **q}), ("/api/health", None)):
                text = self.call(path, body)[1]
                self.assertNotRegex(text, r"secret|10\.1\.2\.3|127\.0\.0\.1|XRAY_", path)
        finally:
            type(self).sp = old
            p.terminate()
            p.wait()
            bad.shutdown()


if __name__ == "__main__":
    unittest.main()
