"""marketdata.py: a mistyped future date in the AMFI/mfapi feed must not become 'as of'."""
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parents[2] / d) for d in ("shared/server", "general")]
import marketdata  # noqa: E402


class FutureNavDate(unittest.TestCase):
    def test_future_dated_nav_is_ignored(self):
        today = date.today()
        fmt = lambda d: d.strftime("%d-%m-%Y")  # noqa: E731
        feed = {"meta": {"scheme_name": "Test Fund"}, "data": [
            {"date": fmt(today + timedelta(days=6)), "nav": "99"},
            {"date": fmt(today - timedelta(days=2)), "nav": "10"},
            {"date": fmt(today - timedelta(days=367)), "nav": "8"}]}
        old = marketdata._get
        marketdata._get = lambda url: feed
        try:
            s = marketdata.scheme(1)
        finally:
            marketdata._get = old
        self.assertEqual(s["navDate"], (today - timedelta(days=2)).isoformat())
        self.assertEqual(s["nav"], 10.0)


class GrowthHistory(unittest.TestCase):
    """Growth chart data: weekly points, daily for the last 60 days, oldest first,
    and one failing index never sinks the others."""
    def feed(self):
        today = date.today()
        rows = [{"date": (today - timedelta(days=i)).strftime("%d-%m-%Y"), "nav": str(100 + i % 7)}
                for i in range(0, 6 * 365) if (today - timedelta(days=i)).weekday() < 5]
        return {"meta": {"scheme_name": "UTI Nifty 50 Index Fund - Direct Plan - Growth"}, "data": rows}

    def test_history_shape(self):
        old = marketdata._get
        marketdata._get = lambda url: self.feed()
        try:
            h = marketdata.history(1)
        finally:
            marketdata._get = old
        pts = h["points"]
        self.assertEqual(pts, sorted(pts))
        first = date.fromisoformat(pts[0][0])
        self.assertLess((date.today() - first).days, 5 * 366 + 10)
        recent = [p for p in pts if (date.today() - date.fromisoformat(p[0])).days <= 59]
        self.assertGreater(len(recent), 35)            # every trading day of the last 60 days
        self.assertLess(len(pts) - len(recent), 270)   # about one a week before that

    def test_growth_errors_are_per_series(self):
        olds = marketdata._get, marketdata.search
        feed = self.feed()
        marketdata.search = lambda q, limit=12: [] if "Smallcap" in q else [{"code": 7, "name": q + " - Direct Plan - Growth"}]
        marketdata._get = lambda url: feed
        try:
            g = marketdata.growth([])
        finally:
            marketdata._get, marketdata.search = olds
        self.assertIn("nifty50", g["indices"])
        self.assertNotIn("smallcap250", g["indices"])
        self.assertIn("smallcap250", g["errors"])
        self.assertEqual(g["asOf"], date.today().isoformat() if date.today().weekday() < 5 else g["asOf"])


if __name__ == "__main__":
    unittest.main()
