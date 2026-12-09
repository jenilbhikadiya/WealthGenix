# NJ WealthGenix

A free AI portfolio health check (the "X-Ray") that turns investors into NJ clients.

| Folder | What it is | Run |
|---|---|---|
| [`web/`](web/) | The website (HTML/JS + small Python server) | `cd web && python3 server.py` → :8080 |
| [`backend/`](backend/) | Spring Boot API for the mobile app: rules engine, statement upload, AI, leads | `cd backend && mvn spring-boot:run` → :8081 |
| [`mobile/`](mobile/) | Flutter app for Android and iOS, same features as the website | `cd mobile && flutter run` |
| [`artifacts/`](artifacts/) | Videos, screenshots and decks, one folder per day (`8_december/`, …) | — |

All fund data is illustrative; non-NJ fund names are fictional.
