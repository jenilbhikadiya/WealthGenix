"""The three apps run on their own: each has its page, files and APIs, and nothing of the others.

    cd web && python3 -m unittest shared/tests/test_apps.py
"""
import contextlib
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
import unittest.mock
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / "shared" / "server"), str(WEB / "general"), str(WEB / "shared" / "tests")]
import marketdata  # noqa: E402
import server  # noqa: E402
from test_production import ask  # noqa: E402
from test_voice import free_port, wait_up  # noqa: E402

ENV = {"XRAY_LLM_BASE_URL": "", "XRAY_LIVE_DATA": "0", "XRAY_TOP_WARM": "0", "XRAY_MFC_ENV": "off", "XRAY_CHAT_LOG": "0", "XRAY_SEARCH_PROVIDER": "",
       "XRAY_STT_URL": "", "XRAY_TTS_URL": ""}
# An API of each app, with the apps that have it.
APIS = {"/api/health": {"general", "client", "partner"}, "/api/voice": {"general", "client", "partner"},
        "/api/v1/auth/me": {"general"}, "/api/nj/demo-logins": {"client", "partner"}}


def start(script, *args, **env):
    return subprocess.Popen([sys.executable, str(WEB / script), *args], cwd=WEB, env={**os.environ, **ENV, **env},
                            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


class EachOnItsOwn(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.port = {app: free_port() for app in server.APPS}
        cls.procs = [start(f"{app}/start.py", "--port", str(p), XRAY_DB_FILE=str(Path(cls.tmp.name) / "t.db")) for app, p in cls.port.items()]
        for p in cls.port.values():
            wait_up(f"http://127.0.0.1:{p}/api/health")

    @classmethod
    def tearDownClass(cls):
        for p in cls.procs:
            p.terminate()
            p.wait()
        cls.tmp.cleanup()

    def test_each_page_is_the_page_of_its_role(self):
        for app, port in self.port.items():
            html = ask(port, "GET", "/?role=partner")[2].decode()  # the old role links change nothing
            self.assertIn(f'data-role="{server.APPS[app]["role"] or "general"}"', html, app)
            self.assertNotIn("<!-- include", html, app)
            self.assertNotIn("roleSelect", html, app)
            self.assertEqual(json.loads(ask(port, "GET", "/api/health")[2])["app"], app)
        self.assertIn('id="partnerDesk"', ask(self.port["partner"], "GET", "/")[2].decode())
        for app in ("general", "client"):
            self.assertNotIn('id="partnerDesk"', ask(self.port[app], "GET", "/")[2].decode())

    def test_everything_a_page_loads_is_served(self):
        for app, port in self.port.items():
            files = set(re.findall(r'(?:src|href)="([^"#:]+)"', ask(port, "GET", "/")[2].decode()))
            self.assertGreater(len(files), 15, app)
            for f in files:
                self.assertEqual(ask(port, "GET", "/" + f)[0], 200, f"{app} {f}")

    def test_no_app_answers_for_another(self):
        for path, apps in APIS.items():
            for app, port in self.port.items():
                self.assertEqual(ask(port, "GET", path)[0] != 404, app in apps, f"{app} {path}")
        for app, port in self.port.items():
            self.assertEqual(ask(port, "POST", "/api/mfc/start", {})[0] != 404, app == "general", app)
            for other in server.APPS:
                for path in (f"/{other}/index.html", f"/{other}/start.py", f"/{other}/css/{other}.css") + ((f"/css/{other}.css",) if other != app else ()):
                    self.assertEqual(ask(port, "GET", path)[0], 404, f"{app} {path}")

    def test_a_login_of_one_role_opens_nothing_in_the_other(self):
        for app, role, token in (("client", "partner", "demo-partner"), ("partner", "ewealth", "demo-ewealth-meera")):
            body = {"role": role, "token": token, "messages": [{"role": "user", "content": "Show my data"}]}
            self.assertEqual(ask(self.port[app], "POST", "/api/nj/ask", body)[0], 401, app)
            names = json.loads(ask(self.port[app], "GET", "/api/nj/demo-logins")[2])
            self.assertNotIn(token, json.dumps(names), app)


class AllThreeAtOnce(unittest.TestCase):
    def test_one_command_starts_them_on_three_ports(self):
        for _ in range(5):
            port = free_port()
            p = start("start.py", "--port", str(port))
            try:
                with contextlib.suppress(RuntimeError):
                    wait_up(f"http://127.0.0.1:{port}/api/health")
                if p.poll() is None:
                    got = [json.loads(ask(port + i, "GET", "/api/health")[2])["app"] for i in range(3)]
                    self.assertEqual(got, ["general", "client", "partner"])
                    return
            finally:
                p.terminate()
                p.wait()
        self.fail("no three free ports in a row")


class OneRankingForAll(unittest.TestCase):
    """The apps share the cache folder: only one of them reads AMFI's 1,300 schemes."""

    def test_only_one_app_builds_the_ranking(self):
        with tempfile.TemporaryDirectory() as d, unittest.mock.patch.object(marketdata, "TOP_LOCK", Path(d) / "top.lock"):
            self.assertTrue(marketdata._claim_build())
            with unittest.mock.patch.object(marketdata, "_load_disk", side_effect=[None, {"funds": []}]) as disk, \
                    unittest.mock.patch.object(marketdata.time, "sleep"), unittest.mock.patch.dict(marketdata._top):
                self.assertFalse(marketdata._claim_build())  # waits, then takes what the other app saved
                self.assertEqual(disk.call_count, 2)
            os.utime(marketdata.TOP_LOCK, (0, 0))  # the app that was building it was stopped
            self.assertTrue(marketdata._claim_build())


if __name__ == "__main__":
    unittest.main()
