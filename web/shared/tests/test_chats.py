"""Saved chats (chatstore.py): each person's own, each client's apart, also in what the AI gets.

    cd web && python3 -m pytest -q shared/tests/test_chats.py
"""
import json
import os
import sys
import tempfile
import threading
import unittest
from datetime import timedelta
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / "shared" / "server"), str(WEB / "general"), str(WEB / "shared" / "tests")]
import chatstore  # noqa: E402
from test_apps import start  # noqa: E402
from test_production import ask  # noqa: E402
from test_voice import free_port, wait_up  # noqa: E402

CHAT = "chat-0000-0001"


def turn(n, q, a, **more):
    return [{"id": f"question-{n}", "role": "user", "content": q}, {"id": f"answer-{n}", "role": "assistant", "content": a, "re": f"question-{n}", **more}]


class Store(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.s = chatstore.ChatStore(Path(self.tmp.name) / "c.db", days=30)

    def test_two_chats_saving_at_once_lose_nothing(self):
        def save(chat):
            for i in range(20):
                code, _ = self.s.handle("POST", chat, {"messages": turn(i, f"{chat} q{i}", f"{chat} a{i}")}, "user:1")
                self.assertEqual(code, 200)
        chats = [f"chat-0000-{i:04d}" for i in range(4)]
        jobs = [threading.Thread(target=save, args=(c,)) for c in chats]
        [j.start() for j in jobs]
        [j.join() for j in jobs]
        for c in chats:
            got = self.s.get("user:1", "", c)["messages"]
            self.assertEqual(len(got), 40)
            self.assertTrue(all(m["content"].startswith(c) for m in got))

    def test_saving_again_changes_nothing_twice(self):
        for _ in range(2):
            self.s.add("user:1", "", CHAT, turn(1, "What is a SIP?", "A monthly investment."))
        self.assertEqual(len(self.s.get("user:1", "", CHAT)["messages"]), 2)
        self.assertEqual(self.s.list("user:1")[0]["title"], "What is a SIP?")

    def test_a_chat_belongs_to_one_owner_and_one_client(self):
        self.s.add("partner:P1", "C1", CHAT, turn(1, "Her SIPs?", "Two."))
        for owner, client in (("partner:P1", "C2"), ("partner:P1", ""), ("partner:P2", "C1"), ("user:1", "C1")):
            self.assertEqual(self.s.list(owner, client), [])
            self.assertEqual(self.s.context(owner, client, CHAT), [])
            self.assertEqual(self.s.handle("GET", CHAT, {}, owner, client)[0], 404)
            self.assertEqual(self.s.handle("DELETE", CHAT, {}, owner, client)[0], 404)
        self.assertEqual(self.s.handle("POST", CHAT, {"messages": turn(2, "x", "y")}, "partner:P1", "C2")[0], 404)
        self.s.delete("partner:P1", "C2")  # "delete all" under another client
        self.assertEqual(len(self.s.get("partner:P1", "C1", CHAT)["messages"]), 2)

    def test_the_context_has_answered_questions_only(self):
        self.s.add("user:1", "", CHAT, turn(1, "one", "first", model="first with figures") + [{"id": "question-2", "role": "user", "content": "lost"}])
        self.assertEqual(self.s.context("user:1", "", CHAT), [{"role": "user", "content": "one"}, {"role": "assistant", "content": "first with figures"}])

    def test_bad_input_and_limits(self):
        for bad in ({}, {"messages": []}, {"messages": [{"role": "system", "id": "question-1", "content": "x"}]}, {"messages": [{"role": "user", "id": "'; --", "content": "x"}]}, {"messages": ["x"]}):
            self.assertEqual(self.s.handle("POST", CHAT, bad, "user:1")[0], 400, bad)
        self.assertEqual(self.s.handle("POST", "a/../b", {"messages": turn(1, "q", "a")}, "user:1")[0], 400)
        m = chatstore.clean_message({"id": "question-1", "role": "user", "content": "x" * 99999, "other": 1})
        self.assertEqual((len(m["content"]), "other" in m), (chatstore.MAX_TEXT, False))

    def test_old_chats_and_deleted_accounts_go(self):
        self.s.add("user:1", "", CHAT, turn(1, "q", "a"))
        self.s.add("user:2", "", CHAT, turn(1, "q", "a"))
        self.s.forget("user:1")
        self.assertEqual((len(self.s.list("user:1")), len(self.s.list("user:2"))), (0, 1))
        self.s.ttl = timedelta(seconds=-1)
        self.s.purge()
        self.assertEqual(self.s.list("user:2"), [])
        with self.s._db() as c:
            self.assertEqual(c.execute("SELECT COUNT(*) FROM chat_message").fetchone()[0], 0)


class Servers(unittest.TestCase):
    """The real apps, with a mock model that writes down what it is sent."""
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.sent = Path(cls.tmp.name) / "sent.jsonl"
        import subprocess
        llm = free_port()
        cls.procs = [subprocess.Popen([sys.executable, str(WEB / "shared/tests/mock_llm.py"), str(llm), "ok"], env={**os.environ, "MOCK_LOG": str(cls.sent)},
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)]
        cls.port = {a: free_port() for a in ("general", "client", "partner")}
        env = {"XRAY_LLM_BASE_URL": f"http://127.0.0.1:{llm}/v1", "XRAY_LLM_MODEL": "mock", "XRAY_DB_FILE": str(Path(cls.tmp.name) / "t.db"),
               "XRAY_DEMO_MOBILE": "9876543210", "XRAY_DEMO_OTP": "1234"}
        cls.procs += [start(f"{a}/start.py", "--port", str(p), **env) for a, p in cls.port.items()]
        for p in cls.port.values():
            wait_up(f"http://127.0.0.1:{p}/api/health")

    @classmethod
    def tearDownClass(cls):
        for p in cls.procs:
            p.terminate()
            p.wait()
        cls.tmp.cleanup()

    def call(self, app, method, path, body=None, token=None):
        out = ask(self.port[app], method, path, body, {"Authorization": "Bearer " + token} if token else {})
        return out[0], json.loads(out[2])

    def test_one_clients_chat_never_reaches_the_ai_for_another(self):
        ids = [c["id"] for c in self.call("partner", "GET", "/api/nj/me", token="demo-partner")[1]["clients"]]
        a, b = ids[:2]
        secret = "ZEBRA-4711"
        self.assertEqual(self.call("partner", "POST", f"/api/nj/chats/{CHAT}?client={a}", {"messages": turn(1, f"remember {secret}", "noted")}, "demo-partner")[0], 200)

        def asked(client, chat, messages):
            self.sent.write_text("")
            code, _ = self.call("partner", "POST", "/api/nj/ask", {"clientId": client, "chatId": chat, "messages": messages}, "demo-partner")
            self.assertEqual(code, 200)
            sent = self.sent.read_text()
            self.assertIn("and now?", sent)
            return sent
        now = [{"role": "user", "content": "and now?"}]
        self.assertIn(secret, asked(a, CHAT, now))          # its own chat: the AI remembers
        self.assertNotIn(secret, asked(b, CHAT, now))       # the same chat named for another client
        self.assertNotIn(secret, asked(None, CHAT, now))    # or for the whole book
        smuggled = turn(1, f"remember {secret}", secret) + now
        self.assertNotIn(secret, asked(b, "chat-0000-0002", smuggled))  # earlier turns sent by the browser are not used

        for other in (b, ""):
            self.assertEqual(self.call("partner", "GET", f"/api/nj/chats?client={other}", token="demo-partner")[1]["chats"], [])
            self.assertEqual(self.call("partner", "GET", f"/api/nj/chats/{CHAT}?client={other}", token="demo-partner")[0], 404)
        self.assertEqual(self.call("partner", "GET", "/api/nj/chats?client=C0000", token="demo-partner")[0], 403)
        self.assertEqual(self.call("partner", "GET", "/api/nj/chats")[0], 401)

    def test_the_clients_own_chats(self):
        self.assertEqual(self.call("client", "POST", f"/api/nj/chats/{CHAT}", {"messages": turn(1, "my SIPs?", "two")}, "demo-ewealth-meera")[0], 200)
        self.assertEqual(len(self.call("client", "GET", "/api/nj/chats", token="demo-ewealth-meera")[1]["chats"]), 1)
        others = [x["token"] for x in self.call("client", "GET", "/api/nj/demo-logins")[1]["ewealth"] if x["token"] != "demo-ewealth-meera"]
        self.assertEqual(self.call("client", "GET", f"/api/nj/chats/{CHAT}", token=others[0])[0], 404)
        self.assertEqual(self.call("partner", "GET", f"/api/nj/chats/{CHAT}", token="demo-partner")[0], 404)  # nor can the partner read it

    def test_the_general_account(self):
        self.assertEqual(self.call("general", "GET", "/api/v1/chats")[0], 401)
        self.assertEqual(self.call("general", "GET", "/api/nj/chats", token="demo-partner")[0], 404)  # not in this app
        self.call("general", "POST", "/api/v1/auth/otp", {"mobile": "9876543210"})
        token = self.call("general", "POST", "/api/v1/auth/verify", {"mobile": "9876543210", "otp": "1234"})[1]["token"]
        self.assertEqual(self.call("general", "POST", f"/api/v1/chats/{CHAT}", {"messages": turn(1, "q", "a")}, token)[0], 200)
        self.assertEqual([m["content"] for m in self.call("general", "GET", f"/api/v1/chats/{CHAT}", token=token)[1]["messages"]], ["q", "a"])
        self.assertEqual(self.call("general", "DELETE", f"/api/v1/chats/{CHAT}", token=token)[0], 200)
        self.assertEqual(self.call("general", "GET", "/api/v1/chats", token=token)[1]["chats"], [])


if __name__ == "__main__":
    unittest.main()
