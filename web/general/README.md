# General app

Any investor, on the public site. http://localhost:8080

```bash
cd web
python3 general/start.py
node general/tests/e2e.mjs      # browser test, needs Playwright
```

Files: `index.html` (landing page, login, scan, report), `js/app.js` (saved scans, "For NJ"), `js/account.js` (OTP login), `js/mfcentral.js`, `accounts.py` (login and saved scans on the server), `css/general.css`.

Everything else comes from `../shared/` (report, charts, chat, robot, translations, server), which the other two apps use too.
More in [`../README.md`](../README.md).
