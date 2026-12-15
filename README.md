# NJ WealthGenix

A free AI portfolio health check (the "scan") that turns investors into NJ clients.

| Folder | What it is | Run |
|---|---|---|
| [`web/`](web/) | The website (HTML/JS + small Python server, which also runs the OTP login and saved scans; no other server needed) | `cd web && python3 server.py` → :8080 |
| [`backend/`](backend/) | Spring Boot API for the mobile app: rules engine, statement upload, AI, leads (the website no longer needs it) | `cd backend && mvn spring-boot:run` → :8081 |
| [`mobile/`](mobile/) | Flutter app for Android and iOS, same features as the website | `cd mobile && flutter run --flavor nj` |
| [`artifacts/`](artifacts/) | Videos, screenshots and decks, one folder per day (`8_december/`, …) | — |

Web and mobile each come in two flavors: **NJ presentation** (everything, for pitching
to NJ leadership) and **real users** (the investor product only). Web:
`python3 server.py --flavor user`; mobile: `flutter run --flavor user` (Android) or
`--dart-define=FLAVOR=user`. Details in [`web/README.md`](web/README.md) and
[`mobile/README.md`](mobile/README.md).

All fund data is illustrative; non-NJ fund names are fictional.
