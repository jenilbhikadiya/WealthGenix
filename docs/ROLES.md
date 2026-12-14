# NJ WealthGenix: the three roles

NJ WealthGenix now runs in three roles from the same website. On the web you pick a role in the **View as** dropdown at the top of the page (General / E-Wealth client / Partner). Inside NJ E-Wealth or Partner Desk, the host app opens the page with the role already set.

| | General | E-Wealth client | Partner |
|---|---|---|---|
| Who | Anyone on the internet | An NJ investor, opened from inside NJ E-Wealth | An NJ Wealth partner (MFD), opened from Partner Desk |
| Where the data comes from | What they upload (CAS PDF / zip) or type in | Their NJ holdings, read straight from NJ (mock for now), plus anything they add from outside NJ | Their whole client book, read straight from NJ (mock for now) |
| Needs MF Central / CAS? | Yes, or manual entry | No. Optional, to add outside holdings | No |
| Main screen | Landing page, X-Ray, report | "Your NJ portfolio" home, X-Ray, report | Client book, client detail, AI copilot |
| AI | General assistant that leans a little to NJ | Assistant that answers from the investor's own NJ data | Copilot that answers about one client using data lookups (tools) |
| Can see other people's data? | No | No, only their own | Only clients in their own book |

All NJ data in this build is **mock data**, clearly labelled "Mock NJ data" in the UI. Names, PANs, ARNs and amounts are fictional.

---

## 1. General (unchanged public X-Ray)

Everything that existed before keeps working:

- Free X-Ray of the whole portfolio (MFs, stocks, IPOs, bonds, FDs, gold) from a CAS PDF/zip, samples, or manual entry.
- Score out of 100, checks, Tax X-Ray, Family X-Ray, what-if simulator, report screen.
- Chat robot that works with or without an X-Ray, in English, Hindi and Gujarati.
- Suggestions can name any fund, but buying is steered to the NJ E-Wealth app (the "little biased" behaviour).

New in this version:

- **India by default.** "Top 10 mutual funds" means Indian funds. Answers switch to another country only when the user names it ("top ETFs in the US"). This applies in all three roles (agent.md section 17b, `market_note` in server.py, `marketOf` in js/ai.js).
- More offline answers for common general questions (NAV, direct vs regular, index funds, emergency fund, SIP stop, rebalancing, crypto, guarantees and more).

## 2. E-Wealth client (inside NJ E-Wealth)

For an investor who is already logged in to NJ E-Wealth. The host app passes a session token, so there is no second login.

What the investor gets:

- **Home card**: total NJ value, value held outside NJ (if shared), monthly SIPs, score, and alerts (SIP stopped, risk mismatch, idle cash, goal at risk, high cost).
- **Instant X-Ray** of their NJ portfolio with no upload. They can still add a CAS or type in holdings from outside NJ; those are merged with the NJ holdings (duplicates removed) for a full-portfolio X-Ray.
- **Chat that knows their portfolio**: "which asset classes am I in?", "is my SIP running?", "am I on track for my goal?", "what is my riskiest fund?". The AI reads their NJ data through the same tools the partner copilot uses, but it is locked to the investor's own client id.
- **Invest / switch buttons** hand control back to the E-Wealth app through the `NJHost` bridge instead of opening an app store link. On the plain web (no host app) a demo toast shows what would happen.
- General questions (top funds, what is a SIP) still get general answers, India by default.

Rules it follows (agent/ewealth.md): only the investor's own data; never another client's; no guarantees; risk-profile aware; buying goes through E-Wealth.

## 3. Partner (NJ Partner Desk)

For an NJ partner looking after many clients.

What the partner gets:

- **Book overview**: number of clients, AUM with NJ, monthly SIP book, clients needing attention.
- **Client list** with search and filters: needs attention, SIP stopped, outside assets, low score, goal at risk, risk mismatch, idle cash, high cost, leads.
- **Client detail**: score ring, alerts, asset-class bar, look-through to underlying (equity / debt / gold / cash), holdings table with "via NJ" or "shared", goal progress, top actions.
- **AI copilot per client**, which answers questions such as:
  - "In which asset class does this client invest?"
  - "Which SIPs are stopped or bounced?"
  - "Does the risk profile match the portfolio?"
  - "Give me a 3-line brief before my call."
  - "Which of my clients have stopped SIPs?" (book-level)
  Each answer shows **"Looked up: ..."**, the tools it used, so the partner can see that the answer came from data.
- The copilot will not show another partner's clients (403 from the API) and says when something is not in the data (PAN, phone, email are never exposed).

Compliance framing in the partner prompt (agent/partner.md): the partner is a distributor, so the copilot talks about MF schemes and "suggestions for discussion", not "financial planning" or "advice"; it reminds about risk profiling and suitability; no return guarantees.

### Copilot tools

| Tool | What it returns | Who can call it |
|---|---|---|
| `book_overview` | Totals for the partner's book | Partner |
| `list_clients` | Clients, filtered (attention, sip_stopped, outside_assets, ...) | Partner |
| `get_client_profile` | Age, risk profile, goal, contact-free profile | Both |
| `get_asset_allocation` | Asset classes and look-through | Both |
| `get_holdings` | Holdings, filter by asset class, held via, name | Both |
| `get_sips` | SIPs with status, day, next due | Both |
| `get_transactions` | Recent transactions | Both |
| `get_xray` | Score, grade, checks, top actions | Both |
| `get_goal_progress` | Goal amount, year, probability | Both |
| `get_alerts` | Derived alerts | Both |

For an E-Wealth client every tool is forced to their own client id, whatever the model asks for.

---

## How it works

```
NJ E-Wealth / Partner Desk app
   └─ WebView opens  https://.../?role=ewealth|partner  + session token
        └─ web page (roles.js) ──► server.py /api/nj/*  ──► njdata.py (scope check) ──► NJ data (mock: web/mock/nj-book.json)
                                         └─ /api/nj/ask ──► model with tools (Qwen, OpenAI-style function calling)
```

- **Role and session**: `js/roles.js` reads the role (`?role=` or the dropdown) and a token (`#token=`, `?token=`, or a `postMessage({type:"nj:session"})` from the host). Every API call sends `X-NJ-Role` and `Authorization: Bearer <token>`. The server decides the scope from the token, never from the page.
- **API** (server.py):
  - `GET /api/nj/me`: partner gets the book overview and client cards; E-Wealth gets their own portfolio.
  - `GET /api/nj/clients/{id}`: one client, 403 if not in scope.
  - `POST /api/nj/ask`: the AI. With a model, it runs a tool-calling loop (max 4 rounds). If the endpoint does not support `tools`, it runs the likely tools itself and puts the results in the prompt. With no model, a rules-based router calls the same tools and writes the answer.
  - `GET /api/nj/demo-logins`: demo tokens for the dropdown (off in the `user` flavor).
- **Host bridge**: `NJHost.send({type:"invest"|"switch"|...})` posts to Android `WebViewCompat.addWebMessageListener` (`NJBridge`), iOS `WKScriptMessageHandler` (`njBridge`), React Native, or Flutter InAppWebView, whichever exists.
- **Going live**: replace `njdata.book()` with calls to NJ's real client/portfolio APIs and `resolve_session()` with NJ's SSO token check. The tools, prompts and UI stay the same.

## Demo logins (mock)

| Role | Token | Person |
|---|---|---|
| Partner | `demo-partner-priya` | Priya Shah, 8 clients |
| Partner | `demo-partner-rahul` | Rahul Mehta, 2 clients |
| E-Wealth | `demo-ewealth-meera` | Meera, 82/100, has outside holdings |
| E-Wealth | `demo-ewealth-arjun` / `-kavita` / `-rohan` / `-farhan` / `-dev` / `-ishaan` / `-riya` | Other Priya clients |

Rebuild the mock book with `node web/scripts/build-nj-mock.mjs` (it scores each client with the real web engine).

## Run it

```
cd web && python3 server.py          # http://localhost:8080
# pick "View as" in the top bar, or open:
#   /?role=ewealth   /?role=partner
```

## Tests

300 prompts, 100 per role, run through the real page code: [role-tests/](role-tests/README.md).

```
cd web && python3 server.py --port 8099 &
node scripts/role-tests.mjs http://localhost:8099          # all roles
node scripts/role-tests.mjs http://localhost:8099 partner  # one role
```

This run used the offline path (the Qwen endpoint is not reachable from the build sandbox): 100/100 per role. Set `XRAY_LLM_*` in `web/.env` and re-run to get the model's answers in the same documents.

## Research notes that shaped this

- **MF Central / Account Aggregator**: AMFI asked MF Central to stop sharing data with third-party apps (Sept 2025), and AA access to MF data is limited (RIAs/PMS, ~2 years of transactions). That is why E-Wealth and Partner read NJ's own records directly, and CAS upload stays as the way to add outside holdings.
- **Distributor rules (SEBI/AMFI)**: an MFD may give advice incidental to MF distribution, must risk-profile, and must not call the service "financial planning" or themselves "financial adviser". The partner copilot is worded accordingly.
- **Wording to review**: the AMFI FAQ says MFDs should not promise a "free portfolio review" in advertisements. The public "Run free X-Ray" button may need legal review before an NJ-branded launch.
- **WebView security**: use `addWebMessageListener` with an origin allowlist on Android (not `addJavascriptInterface`) and `WKScriptMessageHandler` on iOS. The page never trusts a role or client id sent by the browser.

## Known limits

- All NJ data is mock. No real NJ API or SSO is connected.
- Offline answers to Hindi/Gujarati questions about the investor's data come back in English, and some new general templates are English in all three languages. With the model connected, it answers in the chosen language.
- Book-level questions (AUM, SIP book, number of clients) all return the full overview.
- The Flutter app and Spring backend do not have the E-Wealth/Partner roles yet; they run the General role.
