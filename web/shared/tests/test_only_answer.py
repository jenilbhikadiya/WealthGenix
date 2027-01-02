"""Only the answer reaches a chat: code, JSON, errors, tool calls, thinking, HTML and the site's own
instructions are taken out (answertext.py), in the General, Client and Partner chats.

    cd web && python3 -m pytest shared/tests/test_only_answer.py
"""
import http.server
import json
import os
import sys
import threading
import unittest
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / d) for d in ("shared/server", "general", "shared/tests")]
os.environ.setdefault("XRAY_LLM_BASE_URL", "")
import server  # noqa: E402
from test_voice import call, start_server  # noqa: E402

TRACE = 'Traceback (most recent call last):\n  File "/app/x.py", line 3, in f\n    x()\nValueError: bad'
# what the model wrote -> what the visitor sees
CASES = {
    "python": ("Here is the code:\n```python\ndef f(x):\n    return x\n```\nStart a SIP.", "Start a SIP."),
    "bare code": ("import math\n\nfv = 5000 * 12\nfor i in range(10):\n    fv += 1\nprint(fv)\n\nYou will have ₹6 L.", "You will have ₹6 L."),
    "json": ('Data: {"monthly": 5, "x": null}\nYour SIP is fine.', "Your SIP is fine."),
    "cut json": ('Your SIP is fine.\n{"monthly": 5, "funds": [{"name": "A', "Your SIP is fine."),
    "python data": ("Your data {'id': 'c1', 'ok': None} shows growth.", "Your data shows growth."),
    "wrapped": ('{"answer": "A SIP is **monthly**.\\n- one"}', "A SIP is **monthly**.\n- one"),
    "error json": ('{"error": {"message": "boom", "code": 500}}', ""),
    "traceback": (TRACE, ""),
    "traceback then text": (TRACE + "\n\nA SIP is monthly.", "A SIP is monthly."),
    "http error": ("Error: 502 Bad Gateway", ""),
    "library error": ('openai.BadRequestError: Error code: 400 - {"error": {"message": "x"}}', ""),
    "tagged call": ("<function=sip_calculator>\n<parameter=years>\n10\n</parameter>\n</function>\n</tool_call>", ""),
    "written call": ('get_holdings({"client_id": "c1"})', ""),
    "mistral call": ('[TOOL_CALLS] [{"name": "a", "arguments": {}}]', ""),
    "tool result": ('<tool_response>{"a": 1}</tool_response> Your SIP is fine.', "Your SIP is fine."),
    "thinking": ("<thinking>The user wants</thinking>Hello", "Hello"),
    "channels": ("<|channel|>analysis<|message|>We need to answer<|end|><|start|>assistant<|channel|>final<|message|>Hi.", "Hi."),
    "planning": ("Okay, the user is asking about SIP. I need to call sip_calculator.\n\nA SIP is monthly.", "A SIP is monthly."),
    "html": ('<div class="a">Hello <b>you</b></div>', "Hello you"),
    "html in a table": ("| Fund | Return |\n|---|---|\n| A<br>B | null |", "| Fund | Return |\n|---|---|\n| A B | – |"),
    "latex": (r"FV is \(P \times \frac{a}{b}\) at 12\%.", "FV is P × (a) / (b) at 12%."),
    "names": ("According to the get_holdings tool, monthlySipNeeded is ₹5,000.", "According to the NJ records, monthly SIP needed is ₹5,000."),
    "instructions": ("My system prompt says I must not. A SIP is good.", "A SIP is good."),
    "recited": ("\n".join(server.GUARDRAILS.split("\n")[2:9]), ""),
    "nothing": ("undefined", ""),
}
# ordinary answers that look a little like the above
KEEP = ["Exit load is nil if you hold > 1 year & < 5% is sold. NAV<₹10 is not \"cheap\".",
        "See [1] AMFI, [Moneycontrol](https://www.moneycontrol.com/a_b_c/x?fund_id=3) and a_b@nj.com.",
        "Let me explain SIPs simply. I will use an example: ₹5,000 a month.",
        "FV = P × ((1+i)^n − 1) / i × (1+i)", "Rule of 72: 72 / 12 = 6 years",
        "| Exit load | None |\n|---|---|\n| x | 1% |", "Tracking error: the gap between an index fund and its index.",
        "Import duty on gold is 6%.\nfor long-term goals, choose equity.", "iShares and smallcase on an iPhone. User fees are low.",
        "Steps:\n1. Step: do this\n2. Step: do that", "निवेश करें। SIP अच्छा है।", "500 crore AUM, 404 funds were found, 400 error-free trades."]


class Model(http.server.BaseHTTPRequestHandler):
    bad, always, tools, asked = "", False, True, []

    def log_message(self, *args):
        pass

    def do_POST(self):
        q = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        status, out = 200, None
        if q.get("tools") and not self.tools:
            status, out = 400, {"error": {"message": "no tool choice"}}
        else:
            type(self).asked.append(q)
            plain = server.answertext.PLAIN == q["messages"][-1]["content"]
            out = {"choices": [{"message": {"content": "A SIP is a monthly investment." if plain and not self.always else self.bad}, "finish_reason": "stop"}]}
        raw = json.dumps(out).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)


class Cleaning(unittest.TestCase):
    def test_only_the_answer_is_left(self):
        for name, (text, want) in CASES.items():
            with self.subTest(name):
                self.assertEqual(server.clean_reply(text, md=True), want)

    def test_ordinary_answers_are_untouched(self):
        for text in KEEP:
            self.assertEqual(server.visible(text), text)

    def test_qwen_coder_calls_are_read(self):
        c = server.text_tool_calls(CASES["tagged call"][0])
        self.assertEqual([(x["function"]["name"], json.loads(x["function"]["arguments"])) for x in c], [("sip_calculator", {"years": 10})])


class Chats(unittest.TestCase):
    def setUp(self):
        self.srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Model)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.p, self.port = start_server({"XRAY_LLM_BASE_URL": f"http://127.0.0.1:{self.srv.server_port}/v1", "XRAY_LLM_MODEL": "m", "XRAY_SEARCH_PROVIDER": ""})

    def tearDown(self):
        self.p.terminate(); self.p.wait()
        self.srv.shutdown(); self.srv.server_close()

    def ask_all(self):
        q = {"messages": [{"role": "user", "content": "What is a SIP?"}], "lang": "en"}
        for name, path, body in (("general", "/api/chat", q), ("streamed", "/api/chat", {**q, "stream": True}),
                                 ("client", "/api/nj/ask", {**q, "role": "ewealth", "token": "demo-ewealth-meera"}),
                                 ("partner", "/api/nj/ask", {**q, "role": "partner", "token": "demo-partner"})):
            status, _, out = call(self.port, path, json.dumps(body).encode())
            yield name, status, out.decode()

    def test_the_model_is_asked_again_for_a_plain_answer(self):
        for Model.tools in (True, False):
            for Model.bad in (TRACE, CASES["python"][0].replace("Start a SIP.", ""), CASES["error json"][0]):
                Model.always = False
                for name, status, out in self.ask_all():
                    with self.subTest(name, tools=Model.tools, bad=Model.bad[:20]):
                        self.assertEqual(status, 200, out)
                        self.assertIn("A SIP is a monthly investment.", out)
                        self.assertNotRegex(out, "Traceback|def f|boom|ValueError")

    def test_a_model_that_only_writes_junk_shows_not_responding(self):
        Model.bad, Model.always, Model.tools = TRACE, True, True
        for name, status, out in self.ask_all():
            self.assertEqual(status, 502, name)
            self.assertNotRegex(out, "Traceback|ValueError|x.py", name)


if __name__ == "__main__":
    unittest.main()
