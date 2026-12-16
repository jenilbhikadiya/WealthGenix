# No model name on the site (PR #46)

jenil, 16 Dec 2026: never mention Qwen anywhere a visitor can see.

- `before-trust-*.jpg`: the Trust section ("Your data, your consent") said "NJ's own Qwen model" and "NJ's self-hosted Qwen model".
- `after-trust-*.jpg`: it now says "NJ's own AI model" / "NJ's self-hosted AI model" in English, Hindi and Gujarati.
- Chat, report, copilots and errors replace any model name with "NJ AI" (`hide_model` in web/server.py). Test: `web/tests/test_no_model_name.py`.
