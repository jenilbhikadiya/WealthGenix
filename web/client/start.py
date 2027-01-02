#!/usr/bin/env python3
"""Starts the Client app: an NJ client, inside NJ E-Wealth.

    python3 client/start.py   # http://localhost:8081

Options: --port, --flavor nj|user. Settings: web/.env (see .env.example).
"""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "shared" / "server"))
os.environ["XRAY_STARTING"] = "1"  # asks for the password of mfc.lock

import server  # noqa: E402

if __name__ == "__main__":
    server.main(["client"])
