# WealthGenix role tests

300 prompts, 100 per role, run through the same code the website uses. AI: offline (no model configured).

| Role | Document | Checks passed |
|---|---|---|
| General (public X-Ray) | [general.md](general.md) | 100 / 100 |
| E-Wealth client (inside NJ E-Wealth) | [ewealth.md](ewealth.md) | 100 / 100 |
| Partner (NJ Partner Desk) | [partner.md](partner.md) | 100 / 100 |

Prompts and checks: `web/tests/role-cases.mjs`. Runner: `web/scripts/role-tests.mjs`.
To test with the real model, set `XRAY_LLM_BASE_URL`, `XRAY_LLM_API_KEY` and `XRAY_LLM_MODEL` in `web/.env`, start `server.py`, and run the script again: these documents are rewritten with the model's answers.
