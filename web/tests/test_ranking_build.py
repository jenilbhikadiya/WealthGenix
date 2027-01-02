"""The daily ranking (marketdata.build_top): a feed that lags over the holidays, schemes
that closed, and a feed that fails for most schemes."""
import json
import sys
import tempfile
import unittest
import urllib.error
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import marketdata as m  # noqa: E402

HEAD = "Scheme Code;ISIN;ISIN2;Scheme Name;Plan;Option;Net Asset Value;Date\n\n"


def navall(equity, liquid):
    row = lambda c, n: f"{c};-;-;{n};Direct Plan;Growth;10;01-Jan-2027\n"  # noqa: E731
    return (HEAD + "Open Ended Schemes(Equity Scheme - Flexi Cap Fund)\n\nA Mutual Fund\n\n" + "".join(row(c, f"Flexi {c}") for c in equity)
            + "\nOpen Ended Schemes(Debt Scheme - Liquid Fund)\n\nA Mutual Fund\n\n" + "".join(row(c, f"Liquid {c}") for c in liquid))


class Ranking(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old = m._get, m._get_text, m.TOP_CACHE, m.time.sleep, m.warm_top
        m.TOP_CACHE = Path(self.tmp.name) / "top.json"
        m.time.sleep = lambda s: None
        self.warmed = []
        m.warm_top = lambda: self.warmed.append(1)
        m._top.clear()
        m._top.update(rows=[], asOf=None, built=None, state="idle", done=0, total=0, error=None)
        self.age, self.bad, self.calls = {}, set(), {}
        m._get_text = lambda url: navall(range(1, 11), range(11, 14))
        m._get = self.feed

    def tearDown(self):
        m._get, m._get_text, m.TOP_CACHE, m.time.sleep, m.warm_top = self.old
        self.tmp.cleanup()

    def feed(self, url, keep=True):
        code = int(url.rsplit("/", 1)[1])
        self.calls[code] = self.calls.get(code, 0) + 1
        if code in self.bad:
            raise urllib.error.URLError("reset")
        last = date.today() - timedelta(days=self.age.get(code, 0))
        return {"meta": {"scheme_name": f"F{code}", "scheme_category": "Equity Scheme - Flexi Cap Fund"},
                "data": [{"date": (last - timedelta(days=30 * i)).strftime("%d-%m-%Y"), "nav": str(200 - i - code / 10)} for i in range(50)]}

    def test_a_lagging_feed_still_ranks_equity_funds(self):
        self.age = {c: 9 for c in range(1, 11)}  # year-end: liquid funds have a NAV, equity funds stopped 9 days ago
        m.build_top()
        out = m.top(3, 5, "Flexi Cap")
        self.assertEqual((out["state"], out["total"], len(out["list"])), ("ready", 10, 5))
        self.assertEqual(out["asOf"], (date.today() - timedelta(days=9)).isoformat())  # its own date, not the liquid funds'

    def test_a_closed_scheme_is_left_out(self):
        self.age = {3: 60}
        m.build_top()
        self.assertEqual(m.top(3, 25, "Flexi Cap")["total"], 9)

    def test_one_dropped_connection_is_tried_again(self):
        once = set()

        def flaky(url, keep=True):
            if url not in once:
                once.add(url)
                raise urllib.error.URLError("reset")
            return self.feed(url)
        m._get = flaky
        m.build_top()
        self.assertEqual(m.top(3, 25, "Flexi Cap")["total"], 10)

    def test_no_ranking_from_a_few_schemes(self):
        self.bad = set(range(1, 10))  # most of the feed is down: "the top fund in India" would be a guess
        m.build_top()
        self.assertEqual(m._top["state"], "error")
        self.assertNotIn("list", m.top(3, 5, "Flexi Cap"))

    def test_yesterdays_ranking_answers_until_todays_is_ready(self):
        m.build_top()
        d = json.loads(m.TOP_CACHE.read_text())
        d["built"] = (date.today() - timedelta(days=1)).isoformat()
        m.TOP_CACHE.write_text(json.dumps(d))
        m._top.clear()
        m._top.update(rows=[], asOf=None, built=None, state="idle", done=0, total=0, error=None)  # a restart
        out = m.top(3, 5, "Flexi Cap")
        self.assertEqual((out["state"], len(out["list"]), bool(self.warmed)), ("ready", 5, True))


if __name__ == "__main__":
    unittest.main()
