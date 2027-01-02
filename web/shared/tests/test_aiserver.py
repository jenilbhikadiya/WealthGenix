"""aiserver.py against servers shaped like the ones seen in the field: Open WebUI at /api,
a server that streams when not asked to, and one that answers with a web page."""
import http.server
import io
import json
import os
import sys
import threading
import unittest
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / d) for d in ("shared/server", "general", "shared/tests")]
import aiserver as a  # noqa: E402
from test_voice import call, start_server  # noqa: E402

PAGE = b"<!doctype html><html><head><title>Open WebUI</title><script>var key='sk-1234567890abcdef'</script></head><body></body></html>"


class Ui(http.server.BaseHTTPRequestHandler):
    api, names, broken, stream, asked = "/api", ["openlit_monitor", "text-embedding-3", "llama-3", "Qwen3-8B"], ("Qwen3-8B",), True, []

    def log_message(self, *args):
        pass

    def out(self, raw, ctype="application/json", status=200):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self):
        if self.path == self.api + "/models":
            return self.out(json.dumps({"data": [{"id": n} for n in self.names]}).encode())
        self.out(PAGE, "text/html; charset=utf-8")

    def do_POST(self):
        q = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        type(self).asked.append(q)
        if self.path != self.api + "/chat/completions":
            return self.out(PAGE, "text/html; charset=utf-8")
        if q["model"] in self.broken:
            return self.out(b'{"detail": "Model not found"}', status=400)
        lines = [{"sources": []}, {"choices": [{"delta": {"role": "assistant", "content": "A SIP is "}}]},
                 {"choices": [{"delta": {"content": "a monthly investment."}, "finish_reason": "stop"}]}]
        self.out("".join(f"data: {json.dumps(x)}\n\n" for x in lines).encode() + b"data: [DONE]\n\n", "text/event-stream")


class Response(io.BytesIO):
    def __init__(self, raw, ctype):
        super().__init__(raw)
        self.headers, self.status = {"Content-Type": ctype}, 200


class AiServer(unittest.TestCase):
    def setUp(self):
        Ui.api, Ui.names, Ui.asked = "/api", type(self).names, []
        self.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Ui)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = f"http://127.0.0.1:{self.srv.server_port}"

    names = list(Ui.names)

    def tearDown(self):
        self.srv.shutdown(); self.srv.server_close()

    def test_finds_the_address_and_a_model_that_answers(self):
        for base in ("/api", "", "/v1", "/api/v1"):
            c = a.connect(self.url + base, "k", "auto")
            self.assertEqual((c["base"], c["model"], c["works"]), (self.url + "/api", "llama-3", True), base)
        self.assertNotIn("openlit_monitor", [q["model"] for q in Ui.asked])

    def test_a_wrong_model_is_named_with_the_right_ones(self):
        Ui.broken = ("Qwen3-8B", "nope")
        text = "\n".join(a.report(a.connect(self.url + "/api", "k", "nope")))
        self.assertRegex(text, "(?s)FAILED.*HTTP 400.*Model not found.*Qwen3-8B.*nope is not one of them")

    def test_a_web_page_is_described_without_secrets(self):
        Ui.api = "/elsewhere"
        text = "\n".join(a.report(a.connect(self.url + "/api", "k", "x")))
        self.assertIn("/api/chat/completions: a web page, starts with \"Open WebUI\"", text)
        self.assertIn("HTTP 200 (text/html; charset=utf-8)", text)
        self.assertNotIn("sk-", text)
        with self.assertRaisesRegex(a.BadAnswer, "nothing"):
            a.read(Response(b"", ""), "http://x")

    def test_no_connection_is_tried_once(self):
        c = a.connect("http://127.0.0.1:1/api", "k", "auto")
        self.assertEqual((len(c["notes"]), c["works"]), (1, None))

    def test_tool_calls_in_a_stream(self):
        parts = [{"index": 0, "id": "c1", "function": {"name": "rank_funds", "arguments": "{\"n\""}}, {"index": 0, "function": {"arguments": ": 3}"}}]
        raw = "".join("data: " + json.dumps({"choices": [{"delta": {"tool_calls": [p]}}]}) + "\n" for p in parts).encode()
        call_ = a.read(Response(raw, "text/event-stream"))["choices"][0]["message"]["tool_calls"][0]
        self.assertEqual((call_["id"], call_["function"]), ("c1", {"name": "rank_funds", "arguments": "{\"n\": 3}"}))

    def test_the_site_chats_through_it(self):
        p, port = start_server({"XRAY_LLM_BASE_URL": self.url + "/api", "XRAY_LLM_MODEL": "auto", "XRAY_SEARCH_PROVIDER": ""})
        try:
            status, _, raw = call(port, "/api/chat", json.dumps({"messages": [{"role": "user", "content": "hi"}]}).encode())
            self.assertEqual(status, 200, raw)
            self.assertIn(b"monthly investment", raw)
            self.assertEqual(Ui.asked[-1]["model"], "llama-3")
        finally:
            p.terminate(); p.wait()


if __name__ == "__main__":
    unittest.main()
