# Mobile OTP login and saved scans (14 December)

Web app + Spring Boot backend. Demo login: mobile 9876543210, OTP 1234.

| File | What it shows |
|---|---|
| login-mobile-number.jpg | Login screen at the start |
| login-wrong-otp.jpg | Wrong OTP: attempts left |
| login-server-unreachable.jpg | Backend down: retry or continue without saving |
| history-empty.jpg | Logged in, no saved scans yet |
| report-new-scan.jpg | A new portfolio is scanned and saved |
| account-menu.jpg | Account menu: My scans, Log out |
| history-two-scans.jpg | Your previous scans (Account Aggregator + manual) |
| report-opened-from-history.jpg | Saved scan opened: no engine run, no AI call |
| same-portfolio-not-rescanned.jpg | Same holdings entered again: saved report opens instead of a new scan |
| mobile-login-hindi.jpg, mobile-otp-hindi.jpg, mobile-history-hindi.jpg | Phone, Hindi |

Checked in a browser: opening a saved scan makes one request (`GET /api/v1/scans/{id}`);
with a live model, a new portfolio calls `/api/xray` once and is saved; the same
portfolio again calls only `/api/v1/scans/match` and opens the saved report.
