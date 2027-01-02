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
from unittest import mock

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / d) for d in ("shared/server", "general", "shared/tests")]
import aiserver as a  # noqa: E402
from test_voice import call, start_server  # noqa: E402

PAGE = b"<!doctype html><html><head><title>Open WebUI</title><script>var key='sk-1234567890abcdef'</script></head><body></body></html>"


def chunk(content="None", calls=""):
    return (f"ChatCompletionChunk(id='chatcmpl-8f97', choices=[Choice(delta=ChoiceDelta(content={content}, function_call=None, refusal=None, role=None, "
            f"tool_calls={'[' + calls + ']' if calls else 'None'}), finish_reason=None, index=0, logprobs=None, token_ids=None)], created=1767347000, "
            "model='qwencoder4', object='chat.completion.chunk', service_tier=None, usage=None)")


def raw_call(name, args, i=0, content="None"):
    """A tool call as NJ's AI server wrote it into the answer on 2027-01-02: one Python object per streamed piece."""
    piece = "ChoiceDeltaToolCall(index={}, id={}, function=ChoiceDeltaToolCallFunction(arguments={!r}, name={}), type={})"
    parts = [args[k:k + 7] for k in range(0, len(args), 7)]
    return [chunk(content, piece.format(i, f"'chatcmpl-tool-{i}'", "", repr(name), "'function'"))] + \
           [chunk(calls=piece.format(i, "None", x, "None", "None")) for x in parts]


SIP = '{"target_amount": 6484000, "years": 10, "annual_return_pct": 12, "note": "child\'s (goal"}'


class Ui(http.server.BaseHTTPRequestHandler):
    api, names, broken, raw, asked = "/api", ["openlit_monitor", "text-embedding-3", "llama-3", "Qwen3-8B"], ("Qwen3-8B",), None, []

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
        if self.raw and q.get("tools") and q["messages"][-1]["role"] != "tool":
            return self.out("".join("data: " + json.dumps({"choices": [{"delta": {"content": x}}]}) + "\n\n" for x in self.raw).encode(), "text/event-stream")
        lines = [{"sources": []}, {"choices": [{"delta": {"role": "assistant", "content": "A SIP is "}}]},
                 {"choices": [{"delta": {"content": "a monthly investment."}, "finish_reason": "stop"}]}]
        self.out("".join(f"data: {json.dumps(x)}\n\n" for x in lines).encode() + b"data: [DONE]\n\n", "text/event-stream")


class Response(io.BytesIO):
    def __init__(self, raw, ctype):
        super().__init__(raw)
        self.headers, self.status = {"Content-Type": ctype}, 200


class AiServer(unittest.TestCase):
    def setUp(self):
        Ui.api, Ui.names, Ui.asked, Ui.raw = "/api", type(self).names, [], None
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

    def chats(self, raw):
        """The answer of every chat to an AI server that writes its tool call as text."""
        Ui.raw = raw
        p, port = start_server({"XRAY_LLM_BASE_URL": self.url + "/api", "XRAY_LLM_MODEL": "llama-3", "XRAY_SEARCH_PROVIDER": "", "XRAY_LIVE_DATA": "0", "XRAY_TOP_WARM": "0"})
        try:
            q = {"messages": [{"role": "user", "content": "How should I invest for my child's education goal of ₹64.84 L in 10 years?"}], "lang": "en"}
            for name, path, body in (("general", "/api/chat", q), ("streamed", "/api/chat", {**q, "stream": True}),
                                     ("client", "/api/nj/ask", {**q, "role": "ewealth", "token": "demo-ewealth-meera"}),
                                     ("partner", "/api/nj/ask", {**q, "role": "partner", "token": "demo-partner"})):
                Ui.asked.clear()
                status, _, out = call(port, path, json.dumps(body).encode())
                with self.subTest(name):
                    self.assertEqual(status, 200, out)
                    self.assertIn(b"A SIP is a monthly investment.", out)
                    self.assertNotRegex(out.decode(), "ChatCompletion|ChoiceDelta|chatcmpl")
                yield name, list(Ui.asked)
        finally:
            p.terminate(); p.wait()

    def test_a_tool_call_written_as_python_objects_is_run_in_every_chat(self):
        for name, asked in self.chats(raw_call("sip_calculator", SIP)):
            last = asked[-1]["messages"]
            call_ = next(m for m in last if m.get("tool_calls"))["tool_calls"][0]
            self.assertEqual((call_["function"]["name"], json.loads(call_["function"]["arguments"])), ("sip_calculator", json.loads(SIP)), name)
            result = next(m["content"] for m in last if m["role"] == "tool")
            self.assertIn("27,907", result, name)

    def test_one_that_cannot_be_read_is_asked_again_without_tools(self):
        for name, asked in self.chats(raw_call("sip_calculator", SIP)[:4] + ["ChatCompletionChunk(id='chatcm"]):
            self.assertTrue(len(asked) > 1, name)


class Objects(unittest.TestCase):
    def test_any_split(self):
        text = "".join(["Choose well. C"] + [chunk(repr("Hel")), chunk(repr("lo, it's (fine)\n"))] + raw_call("a", SIP) + raw_call("b", "{}", 1) + [" End"])
        for n in (1, 2, 3, 7, 50, len(text)):
            o = a.ObjectText()
            out = "".join(o.feed(text[i:i + n]) for i in range(0, len(text), n)) + o.feed("", last=True)
            self.assertEqual(out, "Choose well. CHello, it's (fine)\n End", n)
            self.assertEqual([(c["id"], c["function"]["name"]) for c in o.calls()], [("chatcmpl-tool-0", "a"), ("chatcmpl-tool-1", "b")])
            self.assertEqual(json.loads(o.calls()[0]["function"]["arguments"]), json.loads(SIP))

    def test_whole_message_and_plain_words(self):
        whole = ("ChatCompletion(id='x', choices=[Choice(finish_reason='tool_calls', index=0, message=ChatCompletionMessage(content='', role='assistant', tool_calls="
                 "[ChatCompletionMessageToolCall(id='t', function=Function(arguments='{\"n\": 3}', name='rank_funds'), type='function')]))])")
        m = a.read(Response(json.dumps({"choices": [{"message": {"content": whole}}]}).encode(), ""))["choices"][0]["message"]
        self.assertEqual((m["content"], m["tool_calls"][0]["function"]), ("", {"name": "rank_funds", "arguments": '{"n": 3}'}))
        o = a.ObjectText()
        self.assertEqual(o.feed("Your Choice (of fund) Choice(s) C", last=True), "Your Choice (of fund) Choice(s) C")

    def test_streamed_chat_and_the_last_guard(self):
        import server
        raw = "".join(raw_call("a", SIP)) + chunk(repr("A SIP is monthly."))
        lines = "".join("data: " + json.dumps({"choices": [{"delta": {"content": raw[i:i + 11]}}]}) + "\n" for i in range(0, len(raw), 11)).encode()
        with mock.patch.object(server, "post_model", lambda *k, **kw: Response(lines, "text/event-stream")):
            self.assertEqual("".join(server.llm_stream([])), "A SIP is monthly.")
        for bad in (raw, "ChatCompletionChunk[id", "id='chatcmpl-1', choices"):
            self.assertNotRegex(server.clean_reply("Fine.\n" + bad, md=True), "ChatCompl|ChoiceD|chatcmpl")
            c = server.StreamCleaner(md=True)
            self.assertNotRegex(c.feed("Fine.\n" + bad) + c.flush(), "ChatCompl|ChoiceD|chatcmpl")


if __name__ == "__main__":
    unittest.main()
