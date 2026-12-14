"""marketdata.py: a mistyped future date in the AMFI/mfapi feed must not become 'as of'."""
import sys
import unittest
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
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


if __name__ == "__main__":
    unittest.main()
