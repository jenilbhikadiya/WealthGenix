# NJ WealthGenix — backend (Spring Boot)

The API the mobile app talks to. It runs the same X-Ray as the website: the rules
engine is a line-by-line Java port of `web/js/engine.js`, and parity tests check
that Riya, Arjun, Meera, Vikram and a manual portfolio score exactly the same as on the web.

- Spring Boot 4.2, Java 21, Maven
- Rules engine (cost, overlap, performance, allocation, goal gap, Tax X-Ray, Family X-Ray)
- Statement upload: CAS PDFs (password-protected too), several files at once, `.zip` bundles; documents that are not statements are rejected and the AI explains what is missing and which statement to upload instead
- AI: calls NJ's hosted model through an OpenAI-compatible endpoint (same prompts and `agent.md` as the website); with no model set, a built-in writer answers in English, Hindi or Gujarati so demos never break
- Partner leads (JSONL file) and live funnel stats for the "For NJ" screen
- Optional live AMFI NAV returns from mfapi.in

## Run

```bash
cd backend
mvn spring-boot:run                # http://localhost:8081
# or
mvn package && java -jar target/wealthgenix-backend-1.0.0.jar
mvn test                           # 17 tests: engine parity, statement parsing, API
```

## Settings (environment variables)

Same names as the website's `.env`.

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8081` | HTTP port |
| `XRAY_LLM_BASE_URL` | empty | OpenAI-compatible base URL of the hosted model. Empty = offline writer |
| `XRAY_LLM_API_KEY` | empty | API key, if the endpoint needs one |
| `XRAY_LLM_MODEL` | `qwen` | Model name |
| `XRAY_AGENT_FILE` | bundled | Path to the agent/system prompt file (defaults to a copy of `web/agent/agent.md`) |
| `XRAY_LIVE_DATA` | `false` | `true` = merge live AMFI NAV returns every 6 hours |
| `XRAY_LEADS_FILE` | `data/leads.jsonl` | Where booked calls are stored |
| `XRAY_CORS_ORIGINS` | `*` | Allowed origins for `/api/**` |

## API (`/api/v1`)

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | Status, AI model, data mode |
| GET | `/bootstrap?demo=true` | Funds, sample investors with scores, partners, benchmarks, tax rules, app links |
| POST | `/xray` | `{input \| sampleId, lang, demo, explain}` → analysis + AI text + partner |
| POST | `/xray/family` | `{members: [{sampleId \| input, relation}]}` → one household score |
| POST | `/chat` | `{analysis, messages, lang}` → answer grounded in the report |
| POST | `/statements` | multipart `files` (+ `password`, `lang`) → holdings, per-document status, AI help |
| POST | `/statements/sample/{cas\|mixed\|invalid}` | Same, with the bundled sample files |
| POST | `/doccheck` | AI guidance for a rejected document (only its type and missing fields are sent) |
| GET | `/funds/search?q=` | Fund search (live data mode) |
| POST/GET | `/leads` | Book a partner call / list leads |
| GET | `/stats` | X-Rays run, calls booked, AUM opportunity |

## Keeping in step with the website

Fund data, phrase books and the agent prompt come from `web/`. After changing the website, run:

```bash
node backend/scripts/sync-from-web.mjs      # config, i18n phrases, parity fixtures, agent.md
node backend/scripts/extract-narrative.mjs  # AI writer templates (en/hi/gu)
cd backend && mvn test                      # parity tests catch any drift
```

All fund data is illustrative; non-NJ fund names are fictional.
