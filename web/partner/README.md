# Partner app

An NJ partner's desk: clients, alerts, one client's page, Partner Copilot. http://localhost:8082

```bash
cd web
python3 partner/start.py
node partner/tests/e2e.mjs      # browser test, needs Playwright
```

Files: `index.html`, `js/desk.js` (the whole desk), `js/app.js` (start), `css/partner.css`, `agent/partner.md` (the AI's instructions).

Everything else comes from `../shared/` (report, charts, chat, robot, translations, server), which the other two apps use too.
More in [`../README.md`](../README.md).
