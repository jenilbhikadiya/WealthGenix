"""marketdata._get: many visitors make one request, an old answer is served while a
new one is fetched, memory stays bounded, and the daily ranking doesn't fill it."""
import json
import sys
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

sys.path[:0] = [str(Path(__file__).resolve().parents[2] / d) for d in ("shared/server", "general")]
import marketdata as md  # noqa: E402


class FeedCache(unittest.TestCase):
    def setUp(self):
        md._cache.clear()
        md._busy.clear()
        self.calls, self.fail, self.delay = [], False, 0

        class Answer:
            def __init__(self, n):
                self.n = n

            def read(self):
                return json.dumps({"n": self.n}).encode()

            def __enter__(self):
                return self

            def __exit__(self, *a):
                return False

        def urlopen(req, timeout=None):
            time.sleep(self.delay)
            self.calls.append(req.full_url)
            if self.fail:
                raise OSError("feed down")
            return Answer(len(self.calls))
        p = mock.patch.object(md.urllib.request, "urlopen", urlopen)
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(md._cache.clear)

    def age(self, url, seconds):
        md._cache[url] = (time.time() - seconds, md._cache[url][1])

    def test_visitors_at_once_share_one_request(self):
        self.delay, got = 0.1, []
        ts = [threading.Thread(target=lambda: got.append(md._get("http://x/1"))) for _ in range(20)]
        [t.start() for t in ts]
        [t.join() for t in ts]
        self.assertEqual((len(self.calls), got), (1, [{"n": 1}] * 20))

    def test_old_answer_is_served_while_refreshing(self):
        md._get("http://x/1")
        self.age("http://x/1", md.TTL + 1)
        self.assertEqual(md._get("http://x/1"), {"n": 1})
        for _ in range(100):
            if len(self.calls) == 2 and not md._busy:
                break
            time.sleep(0.01)
        self.assertEqual(md._get("http://x/1"), {"n": 2})

    def test_feed_down_keeps_the_old_answer(self):
        md._get("http://x/1")
        self.age("http://x/1", md.TTL + 1)
        self.fail = True
        for _ in range(3):
            self.assertEqual(md._get("http://x/1"), {"n": 1})
            time.sleep(0.02)
        self.assertFalse(md._busy)

    def test_a_first_failure_is_reported_and_retried(self):
        self.fail = True
        with self.assertRaises(OSError):
            md._get("http://x/1")
        self.fail = False
        self.assertEqual(md._get("http://x/1"), {"n": 2})

    def test_memory_is_bounded(self):
        with mock.patch.object(md, "CACHE_MAX", 5):
            for i in range(12):
                md._get(f"http://x/{i}")
        self.assertEqual(list(md._cache), [f"http://x/{i}" for i in range(7, 12)])
        md._get("http://x/rank", keep=False)
        self.assertNotIn("http://x/rank", md._cache)


if __name__ == "__main__":
    unittest.main()
