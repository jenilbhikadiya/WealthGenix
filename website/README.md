# NJ Wealth X-Ray — website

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
| `&demo=1` | Forces the deterministic offline AI writer |
| `&fast=1` | Shortens the scanning animation |
| `&theme=light` / `&theme=dark` | Forces a theme (otherwise follows the device, toggle in the nav) |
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
├── agent/agent.md      default agent file (system prompt)
└── server.py           static server + /api/xray, /api/chat, /api/lead
```

## For NJ leadership

The **For NJ** section shows openly how each investor type is handled (acquire, consolidate, retain), the funnel NJ measures (X-Rays → calls → clients → AUM, illustrative assumptions in `config.js` → `business`), the guardrails, and live counters for the demo session. Each report also has a **Business lens** toggle showing lead type, AUM opportunity, switch ideas and the partner it is routed to.

Leads booked from the report are appended to `website/leads.jsonl`.

## Before a real launch

- Replace the illustrative fund data in `js/config.js` with live NAV/TER/returns
  (non-NJ fund names are fictional placeholders).
- Set the exact NJ E-Wealth Play Store / App Store URLs in `appLinks`.
- Replace the demo partners with a real partner lookup.
- Wire a real Account Aggregator (the AA tab is a simulated consent flow).
