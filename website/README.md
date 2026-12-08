# NJ WealthGenix — website

A free AI portfolio health check. An investor enters (or connects) the mutual
funds they hold anywhere; a rules engine computes cost, overlap, performance
vs Nifty 50, allocation and goal gap, and a self-hosted LLM (Qwen) explains
the findings and steers the investor to NJ: NJ schemes that have done better,
an **Invest** button to the NJ E-Wealth app, and a named NJ partner.

## Run it

No install needed: Python 3.9+ only.

```bash
cd website
python3 server.py            # http://localhost:8080
```

Without a model configured the site runs in **demo mode**: a built-in writer
produces the AI text deterministically, so the demo never breaks.

### Connect your hosted model

```bash
cp .env.example .env         # then edit .env
python3 server.py
```

| Variable | Meaning |
|---|---|
| `XRAY_LLM_BASE_URL` | OpenAI-compatible base URL, e.g. `https://host/v1` (vLLM, Ollama, LM Studio, TGI…) |
| `XRAY_LLM_API_KEY` | API key (sent as `Authorization: Bearer …`) |
| `XRAY_LLM_MODEL` | Model name, e.g. `Qwen2.5-72B-Instruct` |
| `XRAY_AGENT_FILE` | Agent / system prompt file (default `agent/agent.md`) |

The nav pill turns green ("AI live · model") once the model is reachable.
The key stays on the server; the browser never sees it.

### The agent file

`agent/agent.md` is sent as the **system prompt** on every request, which is
how the model is "trained" to favour NJ: no fine-tuning needed. Drop in your
own file and restart. The server appends a short output contract (use only
the given numbers, no guaranteed returns) so the report always parses and
stays compliant.

## Demo URLs

| URL | What it does |
|---|---|
| `/?sample=riya&autorun=1` | Runs Riya (non-NJ, score 54/100) on load |
| `/?sample=arjun&autorun=1` | Existing NJ client, positive report (95/100) |
| `/?sample=meera&autorun=1` | Mixed portfolio (82/100) |
| `/?sample=vikram&autorun=1` | Whole portfolio: FDs, bonds, stocks, IPOs, gold and a fund (67/100) |
| `&demo=1` | Forces the deterministic offline AI writer |
| `&lang=hi` / `&lang=gu` | Opens the site in Hindi or Gujarati (also in the globe menu in the nav) |
| `&fast=1` | Shortens the scanning animation |
| `&theme=light` / `&theme=dark` | Forces a theme (otherwise follows the device, toggle in the nav) |
| `&device=android` / `ios` / `web` | Forces where Invest buttons go (normally detected: Android → Play Store, iPhone/iPad → App Store, desktop → NJ E-Wealth web) |
| `&lens=0` | Hides the NJ business view panel on reports |

Opening `index.html` directly from disk also works (demo mode).

## Files

```
website/
├── index.html          page structure
├── css/styles.css      design system + all animations
├── js/config.js        funds, benchmarks, partners, app links, sample investors  ← edit this
├── js/engine.js        rules engine (pure maths, also runs in Node)
├── js/ai.js            calls the model, offline fallback writer
├── js/motion.js        particles, reveals, tilt, magnetic buttons, count-ups
├── js/app.js           UI controller, report, chat, partner lead flow
├── js/cas.js           reads statement PDFs and checks each one has the data the X-Ray needs
├── js/zip.js           opens .zip uploads in the browser (no dependencies)
├── agent/agent.md      default agent file (system prompt)
└── server.py           static server + /api/xray, /api/chat, /api/doccheck, /api/lead
```

## Current data

With the server running and internet access, X-Ray pulls **current data**:

- NJ scheme returns (1/3/5-year CAGR) from **AMFI daily NAVs**, read through the free `mfapi.in` API (`marketdata.py`, cached 6 h).
- **Nifty 50** return from a Nifty 50 index fund's AMFI NAV (`benchmarkLive` in `config.js`).
- **Manual entry** has a search box: type any real scheme name and it is added with its live returns.

Each report shows a "Live data · date" or "Illustrative data" badge and a **Data and sources** list (SEBI, AMFI, NSE Indices, scheme factsheets). The same sources and dates go to the AI, and the agent file tells it to cite only those. Expense ratios and top holdings are not in the AMFI NAV feed, so they stay in `config.js` (update from monthly factsheets). Add `?demo=1`, or set `XRAY_LIVE_DATA=0`, to keep the fixed demo numbers (Riya = 54/100).

## For NJ leadership

The **For NJ** section shows openly how each investor type is handled (acquire, consolidate, retain), the funnel NJ measures (X-Rays → calls → clients → AUM, illustrative assumptions in `config.js` → `business`), the guardrails, and live counters for the demo session. Each report also has a **Business lens** toggle showing lead type, AUM opportunity, switch ideas and the partner it is routed to.

Leads booked from the report are appended to `website/leads.jsonl`.

## Before a real launch

- Replace the illustrative fund data in `js/config.js` with live NAV/TER/returns
  (non-NJ fund names are fictional placeholders).
- Set the exact NJ E-Wealth Play Store, App Store and web URLs in `appLinks`.
- Replace the demo partners with a real partner lookup.
- Wire a real Account Aggregator (the AA tab is a simulated consent flow).

## Features added in December 2026

- **Language setting** (globe button in the nav): English, हिन्दी, ગુજરાતી. The whole page switches, and the AI report and chat are written in that language (by Qwen when live, by the built-in writer in demo mode). Phrase book: `js/i18n.js`.
- **CAS upload**: drop a CAMS/KFintech or NSDL/CDSL statement PDF. It is read in the browser with pdf.js (`vendor/pdfjs`, Apache-2.0) and never uploaded. Try `samples/sample-cas.pdf`, password `ABCDE1234F`. To see the upload check, try `samples/not-a-statement.pdf` (rejected) or `samples/statements-mixed.zip` (one valid CAS, one bank statement, one photo). Holdings whose advisor is NJ's ARN (`njArn` in config) count as "with NJ".
- **Upload check**: every uploaded document is checked before it is used. A statement must show holding names, folio numbers or ISINs, units and current value (plus PAN and a statement date). Anything else (bank statement, salary slip, Form 16, invoice, contract note, scanned image, ...) is rejected, and the AI explains what is missing and which document to upload instead (CAMS/KFintech CAS for mutual funds, NSDL/CDSL CAS for demat holdings), in English, Hindi or Gujarati. Only the detected document type and the missing field names go to the model (`/api/doccheck`); the document itself stays in the browser.
- **Several files and .zip**: pick several PDFs at once, or a .zip of them. The zip is opened in the browser, junk files are skipped, nested zips are opened one level deep, and password-protected or oversized zips are refused with a clear message. Holdings from all valid statements are combined (duplicates removed) and each file shows whether it was used.
- **Tax X-Ray**: an eighth check. Gains harvesting within the ₹1.25 L LTCG exemption, tax losses to book, unused 80C (old regime) and the tax cost and payback of switching to NJ. Rules live in `tax` in `js/config.js`. It does not change the score.
- **What-if simulator**: sliders for SIP and years to goal, plus "switch to the NJ options", re-scored live by the same rules engine.
- **Family X-Ray**: combine sample investors and your own entries into one household report with member scores.
- **Proof of trust**: consent screen before the Account Aggregator fetch, a "Data stays at NJ" badge on every report, and a five-step consent flow in the Trust section.
