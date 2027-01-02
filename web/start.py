#!/usr/bin/env python3
"""Starts all three apps in one terminal: General, Client and Partner.

    python3 start.py   # http://localhost:8080, 8081 and 8082

Options: --port, --flavor nj|user. Settings: web/.env (see .env.example).
"""
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "shared" / "server"))
os.environ["XRAY_STARTING"] = "1"  # asks for the password of mfc.lock

import server  # noqa: E402

if __name__ == "__main__":
    server.main(["general", "client", "partner"])
