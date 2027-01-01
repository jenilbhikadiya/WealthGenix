# NJ WealthGenix

A free AI portfolio health check (the "scan") that turns investors into NJ clients.

This branch (`main`) holds only the website in [`web/`](web/). The full project
(Spring Boot backend, Flutter mobile app, demo CAS statements, role-test docs, and
all artifacts such as videos, screenshots and decks) lives on the
[`main-2`](https://github.com/jenilbhikadiya/WealthGenix/tree/main-2) branch.

## Run the website

```bash
cd web
python3 server.py          # http://localhost:8080
```

Python 3 standard library only, nothing to install (only the MF Central connection needs
`pip install -r requirements.txt`). The same server runs the OTP
login and saved scans, so no other server is needed.

- Login needs an SMS gateway (`XRAY_SMS_URL`). Without it the login is skipped and scans are not saved.
- MF Central shows once its `XRAY_MFC_*` settings are filled in, see `web/README.md`.
- Real-users flavor (investor product only): `python3 server.py --flavor user`.
- Without a `.env` the AI runs in an offline demo mode. To use a hosted model, set
  `XRAY_LLM_BASE_URL`, `XRAY_LLM_API_KEY` and `XRAY_LLM_MODEL`.

More details in [`web/README.md`](web/README.md). Before a public deploy, read its **Going live** section.

All fund data is illustrative; non-NJ fund names are fictional.
