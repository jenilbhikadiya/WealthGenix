# NJ WealthGenix — website

A free AI portfolio health check. An investor enters (or connects) the mutual
funds they hold anywhere; a rules engine computes cost, overlap, performance
vs Nifty 50, allocation and goal gap, and NJ's self-hosted AI explains
the findings and steers the investor to NJ: better schemes from any fund house,
a **Contact an NJ partner for free** button, and a named NJ partner.

## Run it

No install needed: Python 3.9+ only. Three apps, each on its own address:

```bash
cd web
python3 general/start.py     # http://localhost:8080  any investor
python3 client/start.py      # http://localhost:8081  an NJ client, inside NJ E-Wealth
python3 partner/start.py     # http://localhost:8082  an NJ partner's desk
python3 start.py             # all three at once, one password prompt
```

`--flavor user` runs the real-user flavor (see below), `--port 9000` another port. All apps read the same `.env` and `mfc.lock`.

## Who works where

```
web/
├── general/      General app: landing page, login, saved scans, MF Central
├── client/       Client app: the card with the client's NJ holdings, their chat
├── partner/      Partner app: client list, client page, Partner Copilot
│     in each:    index.html  css/  js/  tests/  start.py  (agent/ = the AI's instructions)
├── shared/       what every app uses
│   ├── html/     pieces of page: an index.html takes one with <!-- include name -->
│   ├── js/       scan.js (scan + report), engine.js, rulebook.js, ai.js, chat.js, mascot.js, i18n.js ...
│   │             config.js = partners, phone, links, legal  <- edit this
│   ├── css/      styles.css
│   ├── agent/    agent.md, the AI's instructions for the investor chat and report
│   ├── server/   server.py and its modules; APPS in server.py says which app answers which address
│   └── assets/ vendor/ mock/ samples/ scripts/ tests/
├── start.py      starts all three
├── build.py      a copy of each app to deploy, in dist/
└── .env  mfc.lock  requirements.txt  data/     settings, keys and database, used by all apps
```

- Work on one role stays in that role's folder. A file there wins over the same path in `shared/`.
- A change in `shared/` shows in all three apps: run the tests of all three, and let the others know.
- An app cannot open another one: its server answers 404 for the other apps' files and APIs, and the role is fixed by
  the app, never taken from the address or the request.
- The logo is `shared/assets/brand/ewealth-logo.png` (NJ E-Wealth, from njwealth.in) and `ewealth-icon*.png`, `favicon-32.png`,
  `apple-touch-icon.png` (the Nj mark). `share.png` is the picture of a shared link.

Tests (in `web/`):

```bash
python3 -m pytest -q shared/tests general/tests     # server
for f in shared/tests/*.test.cjs; do node $f; done  # maths, charts, wording
node general/tests/e2e.mjs                          # one app in a real browser; also client/ and partner/ (needs Playwright)
node shared/tests/voice-e2e.mjs; node shared/tests/charlimit-e2e.mjs
```

Without a model configured the report's AI text comes from a built-in writer
(**demo mode**), but the **chats never answer on their own**: every chat answer
(General, E-Wealth, Partner copilot) comes from the AI model. With no model, or
when it fails, the chat says "The AI server is not responding right now" with
Retry, so testing shows exactly how well the model answers. Charts asked for in
a chat are drawn by the app from the data, and the model writes the answer
around them. 50 test questions for a local model: `shared/tests/chat-test-questions.md`.

### Connect your hosted model

```bash
python3 general/start.py     # asks for the password of mfc.lock, which has NJ's AI server and key
python3 shared/server/mfcentral.py check   # tests them, and lists the models when the name is wrong
```

To use another server or model, copy `.env.example` to `.env` and fill in:

| Variable | Meaning |
|---|---|
| `XRAY_LLM_BASE_URL` | OpenAI-compatible base URL, e.g. `https://host/v1` (vLLM, Ollama, LM Studio, TGI…) |
| `XRAY_LLM_API_KEY` | API key (sent as `Authorization: Bearer …`) |
| `XRAY_LLM_MODEL` | Model name as the server lists it, e.g. `Qwen2.5-72B-Instruct`, or `auto`: the server finds the API address (`/api`, `/v1`, ...) and the first chat model that answers, Qwen first, and prints both at start |
| `XRAY_LLM_LABEL` | Name visitors see in "Powered by ..." (default `NJ AI`); the model id is never shown |
| `XRAY_AGENT_FILE` | Agent / system prompt file (default `shared/agent/agent.md`) |
| `XRAY_LLM_TIMEOUT` | Seconds of silence from the model before the server gives up (default `60`) |
| `XRAY_LLM_THINKING` | `auto` (default): Qwen3 "thinks" first only for questions that ask for several things or a format ("how many clients and their scores in a table"), with `XRAY_LLM_THINK_TOKENS` (default 1500) extra tokens so the thinking can't eat the answer; simple questions stay fast. `1` = always think, `0` = never (sent as `chat_template_kwargs`, vLLM / SGLang). Every copilot and chat answer is also checked against what the question asked for (`njdata.requirements`) and rewritten once if a part or the asked format is missing |

The nav pill turns green ("AI live · model") once the model is reachable.
The key stays on the server; the browser never sees it.

### The agent file

`shared/agent/agent.md` is sent as the **system prompt** on every request, which is
how the model is "trained" to favour NJ: no fine-tuning needed. Drop in your
own file and restart. The server appends a short output contract (use only
the given numbers, no guaranteed returns) so the report always parses and
stays compliant.

### The rulebook and how the chat answers

- **129 portfolio rules** live in `shared/js/rulebook.js` (readable list with what fires for each sample investor: `shared/agent/RULES.md`, regenerate with `node web/shared/scripts/rules-doc.mjs`). `shared/js/rules.js` runs them after every scan; the report shows them under **Rule checks**, and the model receives the rules that fired as `analysis.rules` and only explains them. The backend runs the same file (`Rulebook.java`, synced by `node backend/scripts/sync-from-web.mjs`, checked by `RulebookParityTest`).
- **General vs portfolio questions.** The server classifies every chat question. A general question ("what is an expense ratio?") is sent to the model *without* the portfolio, so it cannot answer from it. A portfolio question ("is my portfolio diversified?", "should I keep Zenith Value Fund?") gets general knowledge plus the scan and the fired rules. The latest message is tagged `(Question type: GENERAL|PORTFOLIO)`, and `shared/agent/agent.md` sections 9 to 12 tell the model what to do for each, with eight worked examples.
- **Answer length follows the question.** `njdata.depth()` sorts each chat question into short ("what is NAV?": 2 to 4 sentences), medium, or detailed ("explain", "compare", "plan", several questions in one, or a long question: every part in full plus next steps). The last line of the system prompt (`ANSWER LENGTH ...`) asks for that size, so the cached prefix stays the same, and `njdata.chat_budget()` sets `max_tokens` (500 / 900 / 1600, doubled for Hindi and Gujarati) so a full answer is not cut off. Same for the General chat, E-Wealth and the Partner Copilot. Test: `python3 -m pytest shared/tests/test_answer_length.py` (mock model mode `long`).

### When the model is small, slow or down

Every answer the model writes is checked before anyone sees it, so a small or
quantised model, or no model at all, never shows a broken screen:

- **Chat text** loses markdown, echoed `(Question type: …)` tags, chat tokens like `<|im_end|>`, an `Assistant:` prefix and repeated sentences, also while streaming (`clean_reply`, `StreamCleaner` in `server.py`; `AiService.cleanReply` in the backend).
- **Qwen reasoning** is removed whether it comes as `<think>…</think>`, a lone `</think>`, a cut-off thought or `reasoning_content`. An answer that is empty after that is asked once more with a bigger budget.
- **The model's name is never shown.** Visitors see "NJ's own AI" / `XRAY_LLM_LABEL` (default "NJ AI"). A reply, report field or error that names the model, its id (`XRAY_LLM_MODEL`) or its maker is rewritten to the label (`hide_model` in `server.py`), and `agent.md` / `partner.md` tell the model never to name itself. `shared/tests/test_no_model_name.py` fails if "Qwen" appears in any page, script, translation or prompt.
- **The AI report** JSON is read even with prose, fences or trailing commas around it; only well-formed fields are used and the offline writer fills the rest (three actions with a reason each, every check explained).
- **E-Wealth and Partner copilots**: tool calls written as text (`<tool_call>…`, or a JSON object) are run, a near-miss tool name or a client given by name is fixed (`njdata.tidy_call`), a repeated lookup ends the loop, and an answer that uses none of the looked-up figures is replaced by the rules-based answer from the same data. After 45 s the browser asks for the rules-based answer instead.
- **Model down or too slow**: the chat shows "The AI server is not responding" (or "taking too long") with Retry. There are no built-in chat answers.

Test it without a GPU: `python3 shared/tests/mock_llm.py 9100 dumb` starts a fake OpenAI-compatible model
(modes: `ok`, `think`, `reasoning`, `hermes`, `tools`, `fence`, `error`, `strict`, `dumb`), then
`XRAY_LLM_BASE_URL=http://127.0.0.1:9100/v1 python3 start.py`.

## Login and saved scans (General app)

The site opens on the landing page. **Scan your portfolio** asks for a **mobile OTP login** (the login is cached in this browser until Log out or 30 days), then opens the scan section with a **Connect MF Central** popup (only when MF Central is set up, see below; Skip keeps the site as it was). Login and saved scans run inside the web server itself
(`general/accounts.py`, Python standard library + SQLite), so **no Spring Boot backend is needed**:
`python3 general/start.py` is the only thing to start. OTPs go out through your SMS gateway
(`XRAY_SMS_URL`). Without one the site skips the login: scans work but are not saved.
To test the login without SMS set `XRAY_DEMO_MOBILE` and `XRAY_DEMO_OTP`. After login the
**Your previous scans** list shows every saved scan. Opening one shows its stored
report: the rules engine and the AI model are not run again. A new scan runs only
when the portfolio is new or changed; the server compares a fingerprint of the
normalised holdings, so the same portfolio from MF Central, a CAS upload
or the manual form opens the saved report instead. Each new scan is saved with
its source.

```bash
cd web && python3 general/start.py           # :8080, login + saved scans in web/data/wealthgenix.db
python3 -m pytest general/tests/test_accounts.py      # API tests (OTP rules, fingerprint, save/match/open/delete)
```

The API is the same as the Spring Boot one in `backend/`, so the site can move to a
separate backend later without changing the page:

| Endpoint | What it does |
|---|---|
| `POST /api/v1/auth/otp` `{mobile}` | sends the OTP by SMS (403 without a gateway, except for the test login) |
| `POST /api/v1/auth/verify` `{mobile, otp}` | `{token, expiresAt, user}`; 5 wrong tries, OTP valid 5 minutes |
| `GET /api/v1/auth/me`, `POST /api/v1/auth/logout` | Bearer token |
| `DELETE /api/v1/auth/me` | deletes the account, its sessions and every saved scan ("Delete my account" in the menu; refused for the shared test login) |
| `GET /api/v1/scans` | the user's saved scans, newest first |
| `POST /api/v1/scans/match` `{input}` | the saved scan of this exact portfolio, or `null` |
| `POST /api/v1/scans` `{input, result, source, lang}` | save (same portfolio = same row, updated) |
| `GET` / `DELETE /api/v1/scans/{id}` | open (no engine or AI run) / delete |

Settings (in `.env` or the environment):

| Setting | Default |
|---|---|
| `XRAY_DB_FILE` | `data/wealthgenix.db` (in `web/`, git-ignored, never served) |
| `XRAY_DEMO_MOBILE`, `XRAY_DEMO_OTP`, `XRAY_DEMO_NAME` | empty = off. Set the first two for a shared test login without SMS; never on a public site |
| `XRAY_SESSION_DAYS` | `30` |
| `XRAY_BACKEND_URL` | empty = this server. Set it only to use a separate backend later (`?api=https://host`, cleared with `?api=self`, works on localhost only). |
| `XRAY_SMS_URL`, `XRAY_SMS_API_KEY`, `XRAY_SMS_TEXT` | empty = no login, scans are not saved. With a gateway every mobile gets a random 6-digit OTP |
| `XRAY_SCAN_DAYS` | `30` (saved scans are then deleted; `0` = keep) |
| `XRAY_CHAT_DAYS` | `30` days after its last message a saved chat is deleted; `0` = keep |

If the server can't be reached, the login screen offers **Continue without saving scans**. Only the
General app logs in here; E-Wealth and Partner keep their own logins. Portfolio
data stays on this server.

## Going live

1. Serve the real-user site: `XRAY_FLAVOR=user` (or deploy the copies `python3 build.py` makes: `dist/general`, `dist/client`, `dist/partner`). The default
   `nj` flavor is the presentation: it shows the "For NJ" pages and the sample clients of the Client and Partner apps.
2. Set `XRAY_SMS_URL` (and `XRAY_SMS_API_KEY`). The server POSTs
   `{"mobile": "91XXXXXXXXXX", "otp": "123456", "message": "..."}` with the key as a bearer token; any 2xx
   means accepted. Without it nobody can log in and no scan is saved. Leave `XRAY_DEMO_MOBILE` empty.
3. The AI server and web search come from `mfc.lock`, once its password is given at start. To use others, set `XRAY_LLM_BASE_URL`, `XRAY_LLM_API_KEY` and `XRAY_LLM_MODEL`. Without a model the chats say the AI server is not responding.
4. Set up MF Central (next section), or leave it out: the site then offers CAS upload and manual entry.
5. Put HTTPS in front (nginx, Caddy, a load balancer) and pass `X-Forwarded-For` and `X-Forwarded-Proto`.
   The microphone and sharing need HTTPS, and the per-visitor limits need the visitor's address.
6. In `shared/js/config.js` fill in `advisorLine.phone` and the real `partners`. While the number is all zeros no call or
   WhatsApp button is shown, and while there are no partners reports show "NJ partner desk".
   Fill in `legal.privacy`, `legal.terms` and `legal.grievance` (links or `mailto:`): the footer shows the ones that
   are set. Confirm `distributorName` and `njArn`: the footer and the report show them with the line AMFI asks for,
   "AMFI-registered Mutual Fund Distributor".
7. Start the server a while before opening the site: the first fund ranking of a day reads about 1,300 schemes and
   can take 10 minutes or more. Until it is ready, yesterday's ranking is used (`.cache/` must be writable). If most
   schemes can't be read, no ranking is shown instead of a partial one.
8. Collect the call bookings from `leads.jsonl` (`XRAY_LEADS_FILE`), and back up `data/`.

What the server does by itself (`webguard.py`): serves only the site's own files (an allowlist, so `.env`, the
database, the leads and the source are never reachable), sends security headers, compresses text files, limits
request size and rate per visitor, and deletes saved scans after 30 days (`XRAY_SCAN_DAYS`).

```bash
python3 -m pytest shared/tests/test_production.py shared/tests/test_apps.py   # private files, headers, limits, leads, SMS login
node shared/tests/report-wording.test.cjs   # the built-in report text matches the numbers, 3 languages
node general/tests/e2e.mjs                  # the app in a browser, both flavors (needs Playwright)
```

## MF Central

`shared/server/mfcentral.py` fetches an investor's real holdings with their approval, as NJ's Java integration (`ewaportfoliows`) does:

1. The investor enters PAN and mobile. The server calls `newCasRequest` and builds the address of MF Central's own page.
2. They open that page in a new tab, approve, and save the QR code it gives them. MF Central sends them back to
   `/?mfc=<id>`, which opens the upload step; the first tab works too.
3. They upload the QR code (image or PDF). The server passes the file on with `validateQRCode`, and the holdings come
   back. Then the usual questions and the scan.

Every call is AES encrypted and has a detached RS256 signature, and answers with a missing or wrong signature are
refused. PAN, mobile, QR code and holdings are not logged, and the PAN is not stored. There is no mock: until every
setting is there the site does not show MF Central.

```bash
pip install -r requirements.txt      # the cryptography package, used only for this
# the keys are in mfc.lock (encrypted): the server asks for its password at start
python3 shared/server/mfcentral.py check           # AI server, web search, MF Central's keys and login; fetches nobody's data
python3 shared/server/mfcentral.py try             # one real fetch in the terminal; prints field names, never values
python3 general/start.py             # the whole flow on the site
```

**It uses MF Central's test server only, for now**, so a wrong login cannot lock NJ's production account. It knows only
the test investors MF Central has registered there, not real ones: set `XRAY_MFC_ENV=off` on a public site. To go to
production later, change `ENV`, `HOST` and `PAGE` in `mfcentral.py` and lock the production values (the key files are in
this file's git history up to PR 81, under the same password). `mfc.lock` holds the test values and
keys, encrypted with a password (scrypt, AES-256-GCM). Enter starts the site without MF Central; three wrong passwords
stop it. A server that restarts by itself has nobody to type it: give that service `XRAY_MFC_LOCK_PASSWORD` in its own
secret settings. The same file holds the AI server (`XRAY_LLM_*`) and the web search key (`XRAY_SEARCH_*`); values in `.env` win over it.
To change a value, put `uat.env` with the `.njl` files, or `site.env` for AI and search, in `keys/` (git-ignored), run
`python3 shared/server/mfcentral.py lock` with the same password, and delete `keys/`.

On a public site set `XRAY_MFC_RETURN_URL` to its address (`https://...`). Without it the investor is sent back to
whatever address their browser used.

**Checked on 2027-01-02:** the test server accepts our login, encryption, signature and both request formats. Production
refused the login in NJ's PDFs (HTTP 401), so it needs its own client secret, username and password from NJ. A refused
login is not repeated until the server restarts.

**Open until the first full fetch** with a PAN and mobile registered on the test server:

- whether MF Central sends investors back to an address other than NJ's own site. If not, they upload the QR code in the
  first tab;
- the layout of the holdings. The field names come from NJ's code, which has no sample answer. If they differ, the site
  says the answer could not be read and the server log lists the field names.

`python3 -m pytest general/tests/test_mfcentral.py` runs the flow against a stand-in server (`shared/tests/mock_mfc.py`).

## Two flavors: NJ presentation and real users

Every app has two flavors. Pick one with `XRAY_FLAVOR` in `.env` or with `--flavor`
(the flag wins). The flavor is decided by the server, not by a URL parameter, so
visitors cannot switch it.

```bash
python3 general/start.py --flavor nj      # NJ presentation (default): everything below
python3 general/start.py --flavor user    # real users: the investor product only
python3 build.py                          # copies to deploy, real-user flavor fixed: dist/general, dist/client, dist/partner
python3 build.py partner --flavor nj      # one app, NJ presentation
```

| Shown in the NJ presentation flavor only | Why it is hidden from real users |
|---|---|
| For NJ section (lanes, funnel, guardrails, live scan/lead/AUM counters) and its nav link | Internal business pitch |
| "NJ Partner app · New lead" card after booking a call (shows AUM opportunity) | What the partner sees, not the investor |
| Sample investors tab, "Watch a demo scan" button, "Try a sample statement" link | Demo shortcuts |
| Family scan tab | Builds families from the sample investors only |
| "AI · demo mode" pill and "Explained by … (demo mode)" label | Debug status |
| URL options `sample`, `autorun`, `demo`, `fast` | Ignored in the real-user flavor |

In the real-user flavor the server strips the NJ-only markup from `index.html`
before sending it (blocks wrapped in `<!-- nj-only -->…<!-- /nj-only -->`). In both
flavors the manual form starts from one empty row. Demo
screenshots and sample statements are not served.

After a scan (form, upload or sample), the page switches to the investor's
**report screen**: score, AI summary, findings, AI insights and actions, with the
landing sections out of the way. **New scan** or any nav link brings them back,
and **My scan** in the nav returns to the report.

## Demo URLs (NJ presentation flavor)

| URL | What it does |
|---|---|
| `/?sample=riya&autorun=1` | Runs Riya (non-NJ, score 54/100) on load |
| `/?sample=arjun&autorun=1` | Existing NJ client, positive report (95/100) |
| `/?sample=meera&autorun=1` | Mixed portfolio (82/100) |
| `/?sample=vikram&autorun=1` | Whole portfolio: FDs, bonds, stocks, IPOs, gold and a fund (67/100) |
| `&demo=1` | Forces the deterministic offline AI writer |
| `&lang=hi` / `&lang=gu` | Opens the site in Hindi or Gujarati (also in the globe menu in the nav) |
| `&fast=1` | Shortens the scanning animation |
| `&device=android` / `ios` / `web` | Forces where Invest buttons go (normally detected: Android → Play Store, iPhone/iPad → App Store, desktop → NJ E-Wealth web) |
| `&chat=1` | Opens the Ask WealthGenix chat sheet on load |

## Current data

With the server running and internet access, scan pulls **current data**:

- NJ scheme returns (1/3/5-year CAGR) from **AMFI daily NAVs**, read through the free `mfapi.in` API (`marketdata.py`, cached 6 h).
- **Nifty 50** return from a Nifty 50 index fund's AMFI NAV (`benchmarkLive` in `config.js`).
- **Top funds in India** for the chat ("top 10 mutual funds by 1-year return", "best mid cap fund over 5 years", follow-ups like "in India"): `server.py` reads AMFI's `NAVAll.txt` (every open-ended scheme and its SEBI category), then each Direct Plan - Growth scheme's NAV history from `mfapi.in`, and ranks them (`/api/funds/top?period=1|3|5&n=10&category=Mid%20Cap`). The table builds in the background at start-up (about 1 to 3 minutes the first time), is cached in `.cache/market-returns.json` and rebuilt daily. Until it's ready the chat says it is still loading; if the server can't reach AMFI (or the page runs in demo mode), it says live data isn't available and lists nothing: the fictional sample schemes in `config.js` are never ranked as the market, and no scheme is tagged or added as NJ. Rankings can also be for one calendar year or financial year (`&year=2022`, `&year=2022&fy=1` = FY 2022-23, `&order=worst`); year-by-year returns start in 2013, when Direct plans began. Settings: `XRAY_TOP_WARM=0` (don't build at start-up), `XRAY_TOP_WORKERS` (parallel fetches, default 8).
- **Switch ideas** ("Better options to discuss with an NJ partner"): for a lagging or costly fund, the best real scheme in the same category by 3-year return from the same ranking, from any fund house (`shared/js/data.js` `loadPicks` → `CFG.marketPicks`). NJ is the platform, not the product: no NJ scheme is hard-wired. Without live data the card names no scheme and points to comparing that category on NJ E-Wealth.
- **Manual entry** has a search box: type any real scheme name and it is added with its live returns.

Each report shows a "Live data · date" or "Illustrative data" badge and a **Data and sources** list (SEBI, AMFI, NSE Indices, scheme factsheets). The same sources and dates go to the AI, and the agent file tells it to cite only those. Expense ratios and top holdings are not in the AMFI NAV feed, so they stay in `config.js` (update from monthly factsheets). Add `?demo=1`, or set `XRAY_LIVE_DATA=0`, to keep the fixed demo numbers (Riya = 54/100).

## For NJ leadership

The **For NJ** section shows openly how each investor type is handled (acquire, consolidate, retain), the funnel NJ measures (Scans → calls → clients → AUM, illustrative assumptions in `config.js` → `business`), the guardrails, and live counters for the demo session.

Leads booked from the report are appended to `web/leads.jsonl`.

## Live web search (IPOs, stocks, rates, news)

AMFI data covers mutual funds only. For other questions that need current data, such as
"top 10 IPOs with the highest return in 2026", "Sensex today" or "current FD rates", the
server can search the web (`websearch.py`) in all three roles:

- **General chat** (`/api/chat`): a GENERAL question about IPOs, stocks, indices, gold, rates or
  news, with a time or ranking word ("2026", "today", "top", "price"), is searched before the model
  answers. The top results and the text of the top 2 pages go to the model, which must use only those
  figures, and the answer ends with `Sources (web, date): site link`.
- **E-Wealth and Partner** (`/api/nj/ask`): the same pre-search, plus `web_search` and `fetch_page`
  tools in the tool loop when a backend is configured.
- **No backend configured** (or the search fails): the model is told it has no live data, so it says so,
  names no companies or figures, and points to NSE, BSE, RBI or SEBI.
- **Mutual fund rankings** still come from AMFI (`/api/funds/top`), never from the web.
- **Chat logs in the terminal.** The terminal prints one block per chat message (all three chats): the question, context, web search, data and tools used, each model round with timing, a **SOURCE** line (model directly, model + WEB SEARCH, model + AMFI fund ranking, model + NJ records, or IN THE BROWSER when no model was connected and the chat showed "AI server not responding") and the answer. PANs and phone numbers are masked. `XRAY_CHAT_LOG=full` prints whole answers, `XRAY_CHAT_LOG=0` turns it off (`web/chatlog.py`).
- **Model first (all three chats).** With a model connected, every question goes to the model. `markettools.py` gives it tools: `rank_funds` (any top / best / worst funds question: 1/3/5-year return, a calendar year such as 2022, or a financial year, any category), `fund_returns` (one scheme's returns, year by year), plus `web_search` / `fetch_page` when search is set up. The ranking a question asks for is also put in the prompt, so an endpoint without function calling (or a model that skips the tool) still answers from real AMFI numbers. The built-in answers are used only when no model can be reached, and then the answer is tagged "Built-in answer · AI model not connected". The page re-checks for the model before answering without one. Charts asked for by name are still drawn in the browser.

Set it up in `.env`:

| Variable | What it does |
|---|---|
| `XRAY_SEARCH_PROVIDER` | `tavily`, `brave`, `serper` or `searxng`. Empty = no web search |
| `XRAY_SEARCH_API_KEY` | Key for Tavily, Brave Search API or Serper |
| `XRAY_SEARCH_URL` | SearXNG base URL (self-hosted; enable the `json` format in its `settings.yml`) |
| `XRAY_SEARCH_COUNTRY` | Result country bias, default `in`. India questions also get " India" added |
| `XRAY_SEARCH_RESULTS` / `XRAY_SEARCH_FETCH` | Results per search (5) and pages read per answer (2) |

**Privacy: only the question leaves NJ.** The search provider receives the visitor's question
text and nothing else: no portfolio, scan, holdings, NJ client or partner data, names, PAN or ids.
The server enforces it in code, not by asking the model:

- No search for a PORTFOLIO question ("should I put *my* money in IPOs?").
- No search if the question contains any name the server knows (the investor, their holdings, every
  client, partner, firm and holding in the NJ book) or a PAN, Aadhaar, phone, e-mail, folio/account
  number, ARN, EUIN or client id. The chat then answers without live data.
- When the model calls `web_search`, its query is used only if every word is already in the visitor's
  question (or is a plain word like "India" or the year); otherwise the question itself is searched.
- `fetch_page` opens only links that the search returned for this question, so the model cannot make
  the server call an internal address. Requests carry no cookies and a generic User-Agent.
- For the strictest setup use a self-hosted SearXNG: then even the question goes only to the public
  search engines SearXNG queries, without any API account.

Tests (offline, with a fake SearXNG that logs every request it gets):
`python3 -m pytest shared/tests/test_web_search.py`.

## Before a real launch

- Replace the illustrative fund data in `shared/js/config.js` with live NAV/TER/returns
  (non-NJ fund names are fictional placeholders).
- Set the exact NJ E-Wealth Play Store, App Store and web URLs in `appLinks`.
- Add the real partners (`partners` in `shared/js/config.js`) or a partner lookup.
- Confirm MF Central against the real service (see "MF Central").

## Features added in December 2026

- **Language setting** (globe button in the nav): English, हिन्दी, ગુજરાતી. The whole page switches, and the AI report and chat are written in that language (by Qwen when live, by the built-in writer in demo mode). Phrase book: `shared/js/i18n.js`.
- **CAS upload**: drop a CAMS/KFintech or NSDL/CDSL statement PDF. It is read in the browser with pdf.js (`shared/vendor/pdfjs`, Apache-2.0) and never uploaded. Try `shared/samples/sample-cas.pdf`, password `ABCDE1234F`. To see the upload check, try `shared/samples/not-a-statement.pdf` (rejected) or `shared/samples/statements-mixed.zip` (one valid CAS, one bank statement, one photo). Holdings whose advisor is NJ's ARN (`njArn` in config) count as "with NJ".
- **Upload check**: every uploaded document is checked before it is used. A statement must show holding names, folio numbers or ISINs, units and current value (plus PAN and a statement date). Anything else (bank statement, salary slip, Form 16, invoice, contract note, scanned image, ...) is rejected, and the AI explains what is missing and which document to upload instead (CAMS/KFintech CAS for mutual funds, NSDL/CDSL CAS for demat holdings), in English, Hindi or Gujarati. Only the detected document type and the missing field names go to the model (`/api/doccheck`); the document itself stays in the browser.
- **Several files and .zip**: pick several PDFs at once, or a .zip of them. The zip is opened in the browser, junk files are skipped, nested zips are opened one level deep, and password-protected or oversized zips are refused with a clear message. Holdings from all valid statements are combined (duplicates removed) and each file shows whether it was used.
- **Tax scan**: an eighth check. Gains harvesting within the ₹1.25 L LTCG exemption, tax losses to book, unused 80C (old regime) and the tax cost and payback of switching to NJ. Rules live in `tax` in `shared/js/config.js`. It does not change the score.
- **Family needs** (replaced the what-if simulator, 16 Dec): create needs (retirement, wealth creation, home, child's education, marriage, car, other, emergency fund, life cover) with pre-filled inflation and return, map the scanned holdings (% of each) and monthly SIP to each need, and see current value vs target, projected value, a status (on track, investment required, needs improvement, matured, cover gap), monthly cashflows and the extra SIP or lump sum. Numbers from `XRayEngine.needPlan` / `needsSummary` (engine.js), saved per portfolio in localStorage. Test: `node shared/tests/needs.test.cjs`.
- **Family scan**: combine sample investors and your own entries into one household report with member scores.
- **Proof of trust**: consent screen before the MF Central fetch, a "Data stays at NJ" badge on every report, and a five-step consent flow in the Trust section.

## Robot mascot and Ask WealthGenix chat

A small robot (inline SVG, no image files) floats at the bottom corner of every page and opens the Ask WealthGenix chat as a bottom sheet (85% height on phones, a 420 px panel on desktop) that scales out of the robot. The chat works before any scan (general questions) and switches to the investor's report once one is run. Several chats can run at once, see below.

- **States** (`Mascot.setState`): `idle` (float, antenna pulse, blink every 3-5 s), `thinking` (eyes spin, antenna blinks fast), `talking` (eyes pulse while the answer streams), `error` (x eyes, head shake, Retry button), `happy` (after an answer). The floating robot, the chat header avatar and the typing indicator share the state.
- **Movement**: hovers on a small jet, flies in when the page opens, leaves sparks when dragged, looping or scrolled fast, and lands with a ring (nothing is drawn while it rests; off with reduced motion).
- **Interactive**: eyes follow the cursor (or your last tap), perks up and waves on hover, squishes on press, waves and bounces on tap, tilts with scrolling and shrinks to 48 px when scrolling fast, swings while dragged and snaps to the nearest side edge (remembered in localStorage), does idle tricks every 7-13 s (antenna wiggle, look around, wave, hop, double blink), dozes off after 40 s alone and wakes with a start, looks down and listens while you type, giggles when you click its avatar.
- **Speech bubble** "Need help? Ask me!" once per browser session after 10 s idle; dismissible.
- **Hidden** while the chat is open or on screen, on the MF Central consent card, the call-booking modal and the scan overlay.
- **Streaming**: `POST /api/chat` with `"stream": true` streams plain text from the model (Qwen `<think>` blocks removed). The key stays in `.env` on the server. Without a model the chat shows "The AI server is not responding". If the live model fails or the device is offline, the robot shows the error state with Retry.
- **Accessibility**: `aria-label="Open AI assistant"`, 64 px touch target, keyboard (Enter/Space, Esc closes, focus is trapped in the sheet), `prefers-reduced-motion` gives a static robot. Animations pause when the tab is in the background. Hindi and Gujarati strings are in `shared/js/i18n.js`.

## Several chats at once, and their history

**+** in the chat header opens another chat; the one before keeps answering. Two or more open chats show as tabs
(spinner = answering, dot = new answer), the clock button lists every saved chat. Same in all three apps.

- **Browser**: `shared/js/chats.js` holds the chats of a panel. Each chat has its own message log, context and running
  answer, so nothing is shared between two chats. `chat.js` (Ask WealthGenix) and `partner/js/desk.js` (Copilot) draw and ask.
- **At once**: `chatParallel` in `shared/js/config.js` (default 3) answers per visitor; the next question waits its turn.
- **Server**: `shared/server/chatstore.py`, tables `chat` and `chat_message` in the database of the saved scans. Messages are
  added one by one, so two chats or two browser tabs never overwrite each other.

| App | Address | Whose chats |
|---|---|---|
| General, logged in | `/api/v1/chats[/{id}]` | the account |
| General, no login | none: `localStorage` of this browser, 30 days | this browser; they move into the account at login |
| Client | `/api/nj/chats[/{id}]` | the client of the E-Wealth session |
| Partner | `/api/nj/chats[/{id}]?client=C2001` | the partner, and that one client; no `client` = the whole book |

**Partner: one client's chat never shows under another.** A chat keeps the client it was started on. The owner comes from
the session and the client is checked against the partner's book, and both are in every query. `/api/nj/ask` takes the
earlier turns from the saved chat (`chatId` + `clientId`), not from the browser, so they can't reach the AI for another
client either; without a `chatId` the AI gets the question alone. Tests: `shared/tests/test_chats.py` and the "chats" jobs of the three `e2e.mjs`.

## Slow model: Stop, time limits and fallbacks

- **Chat:** while an answer streams, Send turns into **Stop**. Stop (or Clear, or a new
  question, or closing the tab) closes the request, and `server.py` then cancels its call to
  the model, so Qwen stops generating too. Typing a new question while an answer is coming
  turns the button back into Send: it stops the current answer and asks the new one.
  If the model sends nothing for 90 s (or goes quiet for 45 s mid-answer) the chat shows
  "taking too long" with Retry.
- **Scan report:** if the model is still writing after 6 s, the scan offers
  **Show my report now**, which uses the offline writer. The report call gives up after 45 s.
- Limits live in `LIMIT` at the top of `shared/js/ai.js`.

## Voice bot (all 3 chats)

Every chat (General, E-Wealth client, Partner Copilot) has a mic button next to Send.
Tap it and ask out loud in English, Hindi or Gujarati (the site's language). The words
become the question and go through the same chat as a typed one (same AI model, tools,
rules and charts); the answer appears on screen and is read out; then the bot listens
again, so a conversation runs hands-free. Tap the mic or End, type, or stay quiet for
8 seconds to stop. Stop, and going to another chat, stop the voice too.

| | Best (on-prem) | Without it |
|---|---|---|
| Listening | `XRAY_STT_URL`: NJ's own OpenAI-compatible speech-to-text server (e.g. faster-whisper / Speaches). The browser records the question and `server.py` passes it on (`POST /api/voice/stt`). | The browser listens: on-device where it can (Chrome `processLocally`), else the browser's speech service, which in Chrome sends the spoken question to Google. Only the question, never a portfolio. `XRAY_VOICE_BROWSER_CLOUD=0` allows on-device only. |
| Speaking | `XRAY_TTS_URL`: NJ's own OpenAI-compatible text-to-speech server (e.g. Kokoro-FastAPI, Piper). `POST /api/voice/tts`. Voices per language: `XRAY_TTS_VOICE_EN/HI/GU`. | Only voices that run on the device. Cloud browser voices (like Chrome's "Google हिन्दी") are never used, because answers can hold portfolio figures. With no device voice for the language, the answer stays on screen only. |

What is read out: the answer without markdown, links or the sources line; table rows as
short phrases; long answers stop at a sentence near 900 characters with "The full answer
is on your screen." Files: `shared/js/voice.js`, `voice.py`, `.env.example`. Tests:
`python3 -m pytest shared/tests/test_voice.py` and `node shared/tests/voice-e2e.mjs [screenshot-dir]`
(Chromium with a fake microphone, `shared/tests/mock_voice.py` as the speech server).
Mic needs https or localhost.

## Roles: General, E-Wealth client, Partner

Each role is an app of its own (see "Run it"). In the NJ presentation the Client app has a "Logged in" list to try another sample client.
E-Wealth and Partner read NJ data directly (mock for now, `shared/mock/nj-book.json`, built by `shared/scripts/build-nj-mock.mjs`), through `njdata.py` and `/api/nj/*`.
The partner copilot and E-Wealth chat use tool lookups (`POST /api/nj/ask`). Prompts: `partner/agent/partner.md`, `client/agent/client.md`.
Answers default to India unless the user names another country.
Role tests (300 prompts): `python3 start.py --port 8096`, then `node shared/scripts/role-tests.mjs http://localhost:8096`, outputs in `docs/role-tests/`.
