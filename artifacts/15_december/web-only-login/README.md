# Login and saved scans without Spring Boot (15 Dec)

The website's OTP login and saved scans now run inside `web/server.py` (accounts.py, SQLite).
Only `cd web && python3 server.py` is needed. Demo login: 9876543210 / OTP 1234.

- login-mobile.jpg: login popup, talking to the web server on the same port
- after-login-mfc.jpg: OTP accepted, Connect MF Central popup
- report-saved.jpg: the MF Central scan, saved on the web server
- previous-scans.jpg: after a reload the login is kept and the saved scan is listed

Tested end to end with Playwright: OTP, verify, scan save, reload, open from history (one GET, no re-scan), delete.
