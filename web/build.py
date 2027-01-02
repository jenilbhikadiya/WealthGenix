#!/usr/bin/env python3
"""A ready-to-deploy copy of each app, with only the files that app needs.

    python3 build.py                     # dist/general, dist/client and dist/partner for real users
    python3 build.py partner             # one app
    python3 build.py --flavor nj         # the NJ presentation instead

The flavor is fixed in the copy, and the real-user copy leaves out demo material
(screenshots, sample statements). Run one with:  cd dist/partner && python3 partner/start.py
"""
import argparse
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "shared" / "server"))
from server import APPS, FLAVORS  # noqa: E402

ALWAYS = ["shared", "general/accounts.py", "mfc.lock", "requirements.txt", ".env.example", "README.md"]
NEVER = ["__pycache__", "tests", "scripts"]
DEMO = ["samples", "screenshots"]
FLAVOR_LINE = 'os.environ.get("XRAY_FLAVOR", "nj")'


def build(app: str, flavor: str) -> Path:
    out = ROOT / "dist" / app
    if out.exists():
        shutil.rmtree(out)
    skip = shutil.ignore_patterns(*NEVER, *(DEMO if flavor == "user" else []))
    for name in [app] + ALWAYS:
        src, dst = ROOT / name, out / name
        if src.is_dir():
            shutil.copytree(src, dst, ignore=skip)
        elif src.exists():
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
    server = out / "shared" / "server" / "server.py"
    code = server.read_text(encoding="utf-8")
    assert FLAVOR_LINE in code
    server.write_text(code.replace(FLAVOR_LINE, FLAVOR_LINE.replace('"nj"', f'"{flavor}"'), 1), encoding="utf-8")
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Ready-to-deploy copies of the apps, in dist/")
    ap.add_argument("apps", nargs="*", help=f"{', '.join(APPS)} (default: all)")
    ap.add_argument("--flavor", choices=FLAVORS, default="user", help="user = real users (default), nj = NJ presentation")
    args = ap.parse_args()
    bad = [a for a in args.apps if a not in APPS]
    if bad:
        ap.error(f"unknown app: {', '.join(bad)} (choose from {', '.join(APPS)})")
    for a in args.apps or APPS:
        print(f"built {a} ({args.flavor}): {build(a, args.flavor).relative_to(ROOT)}")
