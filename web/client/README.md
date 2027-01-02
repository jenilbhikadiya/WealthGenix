# Client app

An NJ client who opens WealthGenix inside NJ E-Wealth. No login here: NJ passes the session. http://localhost:8081

```bash
cd web
python3 client/start.py
node client/tests/e2e.mjs      # browser test, needs Playwright
```

Files: `index.html`, `js/app.js` (the home card, the scan of their NJ holdings, their chat), `css/client.css`, `agent/client.md` (extra instructions for the AI).

Everything else comes from `../shared/` (report, charts, chat, robot, translations, server), which the other two apps use too.
More in [`../README.md`](../README.md).
