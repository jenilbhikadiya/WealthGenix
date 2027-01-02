"""The three apps behind one port, for tests only (the real sites never do this).

Each request goes to the app its role names ("role" in the body or X-NJ-Role:
"partner" -> Partner, "ewealth" -> Client) and to General without one, so a test of the shared AI code
needs one server instead of three. test_apps.py and the browser tests check the
apps as they really run, each on its own.

    python3 shared/tests/all_apps.py --port 8099
"""
import io
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
import server  # noqa: E402

APP_OF = {a["role"]: name for name, a in server.APPS.items()}


class AllApps(server.Handler):
    def do_POST(self):
        size = self.headers.get("Content-Length", "")
        if self.path.startswith("/api/nj/") and size.isdigit() and int(size) < 1_000_000:
            raw = self.rfile.read(int(size))
            self.rfile = io.BytesIO(raw)
            try:
                self.app = APP_OF.get(self.headers.get("X-NJ-Role") or json.loads(raw).get("role"), "general")
            except (ValueError, AttributeError):
                pass
        super().do_POST()


if __name__ == "__main__":
    server.Handler = AllApps
    os.environ.setdefault("XRAY_HOST", "127.0.0.1")
    server.main(["general"])
