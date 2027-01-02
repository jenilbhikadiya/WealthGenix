"""Year-based and loosely worded "top funds" questions (jenil 2026-12-16:
"pls provide top 10 which provided highest returns in year 2022" got the
generic reply). Every chat question now goes to the model, with the AMFI
ranking as a tool (markettools.py) and as prompt data.

Unit tests: calendar/financial-year returns, question parsing, ranking by year.
End to end: server.py + tests/mock_mfapi.py (AMFI stand-in) + tests/mock_llm.py
mode `agent` (a model that picks its own tools), and the same with an endpoint
that has no function calling (MOCK_NOTOOLS=1)."""
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request
from datetime import date, timedelta
from pathlib import Path

WEB = Path(__file__).resolve().parents[2]  # web/
sys.path[:0] = [str(WEB / "shared" / "server"), str(WEB / "general")]
import marketdata  # noqa: E402
import markettools  # noqa: E402


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def series(start, end, step=0.001):
    """Daily NAVs (newest first, like scheme()) growing by `step` a day."""
    out, d, v = [], start, 10.0
    while d <= end:
        out.append((d, round(v, 4)))
        v *= 1 + step
        d += timedelta(days=1)
    return out[::-1]


class YearReturns(unittest.TestCase):
    def test_calendar_and_financial_years(self):
        pts = series(date(2020, 6, 1), date(2024, 5, 20))
        cy, fy = marketdata.year_returns(pts)
        self.assertNotIn("2020", cy)  # launched mid-2020: no full 2020
        self.assertEqual(set(cy), {"2021", "2022", "2023", "2024"})  # 2024 so far
        self.assertAlmostEqual(cy["2022"], round((1.001 ** 365 - 1) * 100, 1), delta=0.2)
        self.assertLess(cy["2024"], cy["2023"])  # part year
        self.assertIn("2021", fy)  # FY 2021-22
        self.assertNotIn("2019", fy)

    def test_fund_born_after_year_start_is_left_out(self):
        cy, _ = marketdata.year_returns(series(date(2022, 3, 1), date(2023, 12, 31)))
        self.assertNotIn("2022", cy)
        self.assertIn("2023", cy)


class ParseQuestion(unittest.TestCase):
    def test_loose_and_year(self):
        r = markettools.parse_rank("pls provide top 10 which provided highest returns in year 2022")
        self.assertEqual((r["n"], r["year"], r["fy"], r["assumedFunds"]), (10, 2022, False, True))

    def test_financial_year_forms(self):
        self.assertEqual(markettools.parse_year("top 5 small cap of FY 2022-23"), (2022, True))
        self.assertEqual(markettools.parse_year("best funds fy23"), (2022, True))
        self.assertEqual(markettools.parse_year("best funds 2021-22"), (2021, True))

    def test_not_a_year_or_not_funds(self):
        self.assertIsNone(markettools.parse_rank("top 10 stocks in 2022"))
        self.assertIsNone(markettools.parse_rank("top 10 IPOs 2025"))
        self.assertIsNone(markettools.parse_rank("what is a SIP"))
        self.assertIsNone(markettools.parse_rank("top 10 funds by AUM"))
        self.assertIsNone(markettools.parse_rank("top 10 funds for a 2000 rs sip")["year"])

    def test_advice_is_not_a_ranking(self):
        """2026-12-21 careless-user test: "which fund best give me name" got the
        10 highest 3-year returns (9 sector/theme funds) as "the best funds"."""
        for q in ("i want invest 5000 monthly which fund best give me name", "konsa fund best hai",
                  "sabse best fund mere liye", "मेरे लिए सबसे अच्छा फंड कौन सा है"):
            self.assertIsNone(markettools.parse_rank(q), q)
        for q in ("best flexi cap fund for me", "top 5 funds for me by 3 year return", "which fund gave best return in 2022",
                  "best mutual funds"):
            self.assertIsNotNone(markettools.parse_rank(q), q)
        # The model then wrote a made-up "top Balanced Advantage funds" table without
        # any tool: the prompt now forbids scheme names and figures for this question.
        note = markettools.context("i want invest 5000 monthly which fund best give me name")
        self.assertIn("Do not name any scheme", note)
        self.assertNotIn("FUND-CHOICE", markettools.context("best flexi cap fund for me"))
        md = (Path(__file__).resolve().parents[1] / "agent" / "agent.md").read_text(encoding="utf-8")
        self.assertIn('"Which fund is best for me?"', md)
        self.assertIn("never write a fund table from memory", md)
        self.assertIn("most SIPs start from ₹500", md)

    def test_worst_category_and_hinglish(self):
        r = markettools.parse_rank("worst 5 small cap funds in 2020")
        self.assertEqual((r["order"], r["category"], r["n"]), ("worst", "Small Cap", 5))
        self.assertEqual(markettools.parse_rank("kya 2022 mein sabse zyada return dene wale fund batao")["year"], 2022)


class RankByYear(unittest.TestCase):
    def setUp(self):
        self.saved = dict(marketdata._top)
        rows = [{"code": i, "name": f"Fund {i}", "amc": "X", "sebiCategory": "Equity Scheme - Flexi Cap Fund", "category": "Flexi Cap",
                 "navDate": "2026-12-15", "cagr1": i, "cagr3": i, "cagr5": i, "cy": {"2022": 10 - i, "2023": i}, "fy": {"2022": i}}
                for i in range(1, 6)]
        marketdata._top.update(rows=rows, asOf="2026-12-15", built=date.today().isoformat(), state="ready")

    def tearDown(self):
        marketdata._top.clear()
        marketdata._top.update(self.saved)

    def test_ranks_by_calendar_year(self):
        r = marketdata.top(n=3, year=2022)
        self.assertEqual([x["name"] for x in r["list"]], ["Fund 1", "Fund 2", "Fund 3"])
        self.assertEqual(r["label"]["from"], "2022-01-01")
        self.assertEqual(marketdata.top(n=2, year=2022, order="worst")["list"][0]["name"], "Fund 5")
        self.assertEqual(marketdata.top(n=1, year=2022, fy=True)["label"]["name"], "FY 2022-23")

    def test_years_without_data_say_why(self):
        self.assertEqual(marketdata.top(year=2031)["reason"], "future")
        self.assertEqual(marketdata.top(year=2010)["reason"], "before-direct")
        self.assertEqual(marketdata.top(year=2019)["reason"], "no-data")
        out = markettools.rank({"year": 2019})
        self.assertIn("Offer the ranking by 1, 3 or 5-year return", out["note"])
        self.assertEqual(out["schemes"], [])


class EndToEnd(unittest.TestCase):
    """The model gets every question and calls rank_funds itself."""
    notools = False

    @classmethod
    def setUpClass(cls):
        cls.procs, cls.tmp = [], tempfile.mkdtemp()
        cls.log = os.path.join(cls.tmp, "llm.jsonl")
        fp, mp, cls.sp = free_port(), free_port(), free_port()
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "mock_mfapi.py"), str(fp)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "mock_llm.py"), str(mp), "agent"],
                                          env={**os.environ, "MOCK_LOG": cls.log, **({"MOCK_NOTOOLS": "1"} if cls.notools else {})},
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        env = {**os.environ, "XRAY_LLM_BASE_URL": f"http://127.0.0.1:{mp}/v1", "XRAY_MF_API": f"http://127.0.0.1:{fp}",
               "XRAY_NAVALL_URL": f"http://127.0.0.1:{fp}/NAVAll.txt", "XRAY_TOP_CACHE": os.path.join(cls.tmp, "top.json"),
               "XRAY_SEARCH_PROVIDER": ""}
        cls.procs.append(subprocess.Popen([sys.executable, str(WEB / "shared" / "tests" / "all_apps.py"), "--port", str(cls.sp)], stdin=subprocess.DEVNULL, cwd=WEB, env=env,
                                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        for _ in range(150):  # the ranking table builds in the background
            try:
                j = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{cls.sp}/api/funds/top?n=1", timeout=1).read())
                if j.get("state") == "ready":
                    return
            except OSError:
                pass
            time.sleep(0.2)

    @classmethod
    def tearDownClass(cls):
        for p in cls.procs:
            p.terminate()

    def chat(self, q, stream=False):
        req = urllib.request.Request(f"http://127.0.0.1:{self.sp}/api/chat", data=json.dumps({"messages": [{"role": "user", "content": q}], "stream": stream}).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
        with urllib.request.urlopen(req, timeout=30) as r:
            raw = r.read().decode()
        return {"reply": raw} if stream else json.loads(raw)

    def test_jenils_question_gets_a_2022_table(self):
        j = self.chat("pls provide top 10 which provided highest returns in year 2022")
        self.assertIn("calendar year 2022", j["reply"])
        self.assertGreaterEqual(j["reply"].count("\n| "), 10)
        if not self.notools:
            self.assertEqual(j["tools"][0]["name"], "rank_funds")
            self.assertEqual(j["tools"][0]["args"].get("year"), 2022)

    def test_streamed_answer(self):
        j = self.chat("top 5 small cap of FY 2022-23", stream=True)
        self.assertIn("FY 2022-23", j["reply"])
        self.assertIn("Small Cap", j["reply"])

    def test_future_year_is_honest(self):
        j = self.chat("funds that gave max returns in 2030")
        self.assertIn("2030 has not happened yet", j["reply"])
        self.assertNotIn("| 1 |", j["reply"])

    def test_ranking_is_in_the_prompt_too(self):
        self.chat("highest return in 2023?")
        with open(self.log) as f:
            last = [json.loads(x) for x in f if x.strip()][-1]
        self.assertIn("AMFI RANKING FOR THIS QUESTION", last["system"])
        self.assertIn("rank_funds", last["system"])  # the TOOLS note

    def test_concept_question_goes_to_the_model_untouched(self):
        j = self.chat("explain expense ratio vs exit load")
        self.assertTrue(j["reply"].startswith("AGENT"), j)
        self.assertEqual(j.get("tools") or [], [])


class EndToEndNoFunctionCalling(EndToEnd):
    """An endpoint without function calling answers from the ranking in the prompt."""
    notools = True


if __name__ == "__main__":
    unittest.main()
