# Connect MF Central popup and the new login flow (web)

jenil, 14 Dec 2026. Web only; the Flutter app is unchanged for now.

- The landing page shows first. **Scan your portfolio** opens the mobile OTP login (demo 9876543210 / 1234).
- After login the page scrolls to the scan section and the **Connect MF Central** popup opens (en / hi / gu, light and dark, phone).
  Connect: consent card, animated fetch from CAMS and KFintech, then the scan. Skip: the site works as before.
- The login is cached in the browser (token + expiry) until Log out or 30 days; reload keeps you logged in and checks the token with the server.
- "Account Aggregator" is now "MF Central" everywhere on the web (tab, consent copy, trust section, saved-scan source, AI prompts). The mock portfolio is mutual funds only, since MF Central only covers mutual funds. It is still clearly labelled as a hackathon mock.

`before-*` = main before this change, the rest = after.
