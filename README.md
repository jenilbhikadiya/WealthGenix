# NJ WealthGenix

A free AI portfolio health check (the "scan") that turns investors into NJ clients.

This branch (`main`) holds only the website in [`web/`](web/). The full project
(Spring Boot backend, Flutter mobile app, demo CAS statements, role-test docs, and
all artifacts such as videos, screenshots and decks) lives on the
[`main-2`](https://github.com/jenilbhikadiya/WealthGenix/tree/main-2) branch.

## Three apps, one folder each

| App | For | Folder | Start (in `web/`) | Opens at |
|---|---|---|---|---|
| General | any investor, public site | [`web/general/`](web/general/) | `python3 general/start.py` | http://localhost:8080 |
| Client | NJ clients, inside NJ E-Wealth | [`web/client/`](web/client/) | `python3 client/start.py` | http://localhost:8081 |
| Partner | NJ partners, the partner desk | [`web/partner/`](web/partner/) | `python3 partner/start.py` | http://localhost:8082 |

`python3 start.py` starts all three. What they have in common (report, charts, chat, robot, rules, AI server) is in
[`web/shared/`](web/shared/): a change there shows in every app.

Python 3 standard library only, nothing to install (only the MF Central connection needs
`pip install -r requirements.txt`). The General app also runs the OTP login and saved scans, so no other server is needed.

- Login needs an SMS gateway (`XRAY_SMS_URL`). Without it the login is skipped and scans are not saved.
- MF Central, see `web/README.md`.
- Real-users flavor (investor product only): add `--flavor user` to any start command.
- Each start command asks for one password at start. It opens `web/mfc.lock`, which holds the keys of MF Central, the AI
  server and web search. Enter starts without them.

More details in [`web/README.md`](web/README.md). Before a public deploy, read its **Going live** section.

All fund data is illustrative; non-NJ fund names are fictional.
