#!/usr/bin/env python3
"""Build a ready-to-deploy copy of the site for one flavor.

    python3 build.py user        # -> dist/user/  real users: investor product only
    python3 build.py nj          # -> dist/nj/    NJ presentation: everything

The copy has the flavor baked in: index.html keeps only that flavor's markup,
js/flavor.js is fixed, and its server.py defaults to that flavor. The
real-user build also leaves out demo material (screenshots, sample
statements). Run it with:  cd dist/user && python3 server.py
"""
import shutil
import sys
from pathlib import Path

from server import FLAVORS, flavor_html, flavor_js

ROOT = Path(__file__).resolve().parent
COMMON = ["index.html", "assets", "css", "js", "vendor", "agent", "server.py", "marketdata.py", "njdata.py", "websearch.py", "voice.py", "webguard.py", "accounts.py", "aiserver.py", "mfcentral.py", "mfc.lock", "requirements.txt", "agentprompt.py", "chatlog.py", "ctxbudget.py", "markettools.py", "mock", ".env.example", "README.md", "robots.txt", "manifest.webmanifest"]
NJ_ONLY = ["samples", "screenshots"]
USER_SAMPLES: list = []


def build(flavor: str) -> Path:
    out = ROOT / "dist" / flavor
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    for name in COMMON + (NJ_ONLY if flavor == "nj" else USER_SAMPLES):
        src = ROOT / name
        if not src.exists():
            continue
        dst = out / name
        dst.parent.mkdir(parents=True, exist_ok=True)
        if src.is_dir():
            shutil.copytree(src, dst, ignore=shutil.ignore_patterns("__pycache__"))
        else:
            shutil.copy2(src, dst)
    (out / "index.html").write_text(flavor_html((ROOT / "index.html").read_text(encoding="utf-8"), flavor), encoding="utf-8")
    (out / "js" / "flavor.js").write_text(flavor_js(flavor), encoding="utf-8")
    srv = out / "server.py"
    code = srv.read_text(encoding="utf-8")
    code = code.replace('os.environ.get("XRAY_FLAVOR", "nj")', f'os.environ.get("XRAY_FLAVOR", "{flavor}")', 1)
    srv.write_text(code, encoding="utf-8")
    return out


if __name__ == "__main__":
    wanted = sys.argv[1:] or list(FLAVORS)
    bad = [f for f in wanted if f not in FLAVORS]
    if bad:
        sys.exit(f"usage: python3 build.py [{'|'.join(FLAVORS)}] ...  (unknown: {', '.join(bad)})")
    for f in wanted:
        print(f"built {f}: {build(f).relative_to(ROOT)}")
