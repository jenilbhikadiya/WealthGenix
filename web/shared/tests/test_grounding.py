"""E-Wealth and Partner answers about NJ records are always grounded in the records.

    cd web && python3 -m unittest shared/tests/test_grounding.py

Found in the 2026-12-20 retest with a real small Qwen model: asked "Show my SIPs
in a table", the E-Wealth chat answered without calling any tool and made up
five SIPs (HDFC Balanced Fund, SBI Bluechip...). Meera's real SIPs are
different. Now, when the model answers a question about the person's own data
without looking anything up, the server runs the lookups the question needs
(njdata.route), gives them to the model as tool results and asks again.
General questions ("What is a SIP?", market rankings) are left alone.
"""
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / "shared" / "server"), str(WEB / "general")]
sys.path.insert(0, str(WEB / "shared" / "tests"))
os.environ.setdefault("XRAY_LLM_BASE_URL", "")
import njdata  # noqa: E402
from test_ai_hygiene import free_port  # noqa: E402

MEERA = next(c["ewealthToken"] for c in njdata.book()["clients"] if c["profile"]["name"].startswith("Meera"))


class Grounding(unittest.TestCase):
    """mock_llm `ok` mode never calls a tool: it is the model that skips the lookup."""
    procs = []

    @classmethod
    def setUpClass(cls):
        cls.log = tempfile.NamedTemporaryFile("w+", suffix=".jsonl", delete=False).name
        mp, cls.sp = free_port(), free_port()
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "mock_llm.py"), str(mp), "ok"],
                                          env={**os.environ, "MOCK_LOG": cls.log}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        env = {**os.environ, "XRAY_LLM_BASE_URL": f"http://127.0.0.1:{mp}/v1", "XRAY_TOP_WARM": "0", "XRAY_LIVE_DATA": "0"}
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "all_apps.py"), "--port", str(cls.sp)], stdin=subprocess.DEVNULL, cwd=WEB, env=env,
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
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

    def ask(self, role, token, q, client=None):
        body = {"messages": [{"role": "user", "content": q}], "lang": "en", **({"clientId": client} if client else {})}
        req = urllib.request.Request(f"http://127.0.0.1:{self.sp}/api/nj/ask", data=json.dumps(body).encode(),
                                     headers={"Content-Type": "application/json", "X-NJ-Role": role, "Authorization": "Bearer " + token})
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read())

    def test_own_data_question_gets_the_records(self):
        out = self.ask("ewealth", MEERA, "Show my SIPs in a table")
        self.assertEqual([t["name"] for t in out["tools"]][:1], ["get_sips"])
        self.assertIn("LIVE(tools)", out["reply"])

    def test_partner_book_question_gets_the_records(self):
        out = self.ask("partner", "demo-partner", "How is my book doing?")
        self.assertIn("book_overview", [t["name"] for t in out["tools"]])
        self.assertIn("LIVE(tools)", out["reply"])

    def test_general_question_is_left_alone(self):
        out = self.ask("ewealth", MEERA, "What is a SIP?")
        self.assertEqual(out["tools"], [])
        self.assertNotIn("LIVE(tools)", out["reply"])


class ToolEcho(unittest.TestCase):
    """Same retest: the E-Wealth chat showed visitors the raw definition of a tool,
    <tools>{"type": "function", "function": {"name": "get_holdings", ...}}</tools>."""

    def setUp(self):
        import server
        self.s = server

    ECHO = ('<tools>\n{"type": "function", "function": {"name": "get_holdings", "description": "The client\'s holdings",'
            ' "parameters": {"type": "object", "properties": {"held_via": {"type": "string"}}}}}\n</tools>')

    def test_echoed_definition_becomes_a_call(self):
        calls = self.s.text_tool_calls(self.ECHO)
        self.assertEqual([c["function"]["name"] for c in calls], ["get_holdings"])
        self.assertEqual(json.loads(calls[0]["function"]["arguments"]), {})  # the schema is not passed as arguments

    def test_never_shown(self):
        self.assertEqual(self.s.clean_reply(self.ECHO, md=True), "")
        self.assertEqual(self.s.clean_reply("Here you go.\n" + self.ECHO, md=True), "Here you go.")

    def test_empty_numbered_items_dropped(self):
        self.assertEqual(self.s.clean_reply("Steps:\n\n1. Set a goal\n\n2.\n\n3.\n\n4. Start a SIP", md=True),
                         "Steps:\n\n1. Set a goal\n\n4. Start a SIP")


class QuestionLanguage(unittest.TestCase):
    """Same retest: a Hindi question on the English site got an English answer."""

    def test_script_picks_the_language(self):
        import server
        self.assertEqual(server.question_lang("en", "मेरे पोर्टफोलियो में कितना इक्विटी है?"), "hi")
        self.assertEqual(server.question_lang("en", "SIP શું છે?"), "gu")
        self.assertEqual(server.question_lang("en", "sabse zyada return dene wale fund"), "en")
        self.assertEqual(server.question_lang("gu", "What is a SIP?"), "gu")  # the site's language wins
        self.assertIn("Hindi", server.lang_note(server.question_lang("en", "मेरा SIP कितना है?"), chat=True))


class ClientBook(unittest.TestCase):
    def test_clients_without_a_sip(self):
        scope = {"role": "partner", "partner": "P1001"}
        out = njdata.run_tool(scope, "list_clients", {"filter": "no_sip"})
        self.assertEqual([c["name"] for c in out["clients"]], ["Kavita Joshi"])
        for q in ("Which clients have had no SIP for 3 months?", "clients without any SIP"):
            self.assertIn(("list_clients", {"filter": "no_sip", "sort": "value"}), njdata.route(scope, q, None)["calls"], q)
        self.assertIn(("list_clients", {"filter": "sip_stopped", "sort": "value"}), njdata.route(scope, "Which clients have stopped SIPs?", None)["calls"])

    def test_demo_due_dates_are_never_in_the_past(self):
        from datetime import date
        due = [s["nextDue"] for c in njdata.book()["clients"] for s in c["sips"] if s["nextDue"]]
        self.assertTrue(due and min(due) >= date.today().isoformat())


if __name__ == "__main__":
    unittest.main()


class HoldingFilters(unittest.TestCase):
    """A filter that matches nothing is dropped, and whole-portfolio totals always come back."""

    def setUp(self):
        import njdata
        self.nj = njdata
        meera = next(c for c in njdata.book()["clients"] if c["profile"]["name"].startswith("Meera"))
        self.scope = {"role": "ewealth", "client": meera["id"]}

    def test_name_filter_matching_nothing_is_ignored(self):
        r = self.nj.run_tool(self.scope, "get_holdings", {"held_via": "outside", "name": "outside"})
        self.assertGreater(r["count"], 0)
        self.assertEqual(r["filtersIgnoredBecauseNothingMatched"], ["name=outside"])

    def test_whole_portfolio_totals(self):
        r = self.nj.run_tool(self.scope, "get_holdings", {"kind": "mf", "held_via": "outside"})
        self.assertEqual(r["wholePortfolio"]["outsideValue"], 1276000)


class PhraseLoop(unittest.TestCase):
    def test_loop_kept_once(self):
        import server
        out = server.clean_reply("Intro line.\n" + "के बारे में आईडी आई निवेश के वितरण " * 30 + "end", True)
        self.assertEqual(out.count("आईडी"), 1)
        self.assertTrue(out.startswith("Intro line."))

    def test_table_untouched(self):
        import server
        t = "| " + " | ".join(["---"] * 14) + " |\n| a | b |"
        self.assertIn("---", server.clean_reply(t, True))


class NonEnglishGrounding(unittest.TestCase):
    def test_hindi_question_gets_client_basics(self):
        import server
        self.assertEqual(server.question_lang("en", "मेरे पोर्टफोलियो में कितना इक्विटी है?"), "hi")


class RupeeWords(unittest.TestCase):
    """Tool data carries rupee figures in words too, so a small model can't slip a decimal."""

    def test_book_overview_in_crore_and_lakh(self):
        import njdata
        r = njdata.run_tool({"role": "partner", "partner": "P1001"}, "book_overview", {})
        self.assertEqual(r["aumWithNJ_inr"], "₹2.16 crore")
        self.assertEqual(r["outsideNJ_inr"], "₹28.05 lakh")

    def test_small_amount(self):
        import njdata
        self.assertEqual(njdata.inr_text(14000), "₹14,000")


class ProfileAlerts(unittest.TestCase):
    def test_profile_carries_risk_mismatch(self):
        import njdata
        r = njdata.run_tool({"role": "partner", "partner": "P1001"}, "get_client_profile", {"client_id": "C2003"})
        self.assertIn("Riskier than the risk profile", [a["title"] for a in r["alerts"]])


def test_total_money_question_is_grounded():
    """2026-12-21 careless-user voice test: "how much money i have total" ran
    no tool and the model invented ₹15,290,000 (the real total is ₹18.36 lakh)."""
    import njdata
    s = njdata.resolve_session("ewealth", "demo-ewealth-meera")
    for q in ("How much money I have total.", "what is my net worth", "kitna paisa hai mere paas", "total value of my portfolio"):
        plan = njdata.route(s, q, None)
        assert plan and ("get_asset_allocation", {}) in plan["calls"], q
    assert njdata.run_tool(s, "get_asset_allocation", {})["totalValue_inr"] == "₹18.36 lakh"
