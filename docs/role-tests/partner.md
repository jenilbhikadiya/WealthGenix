# Role tests: Partner (NJ Partner Desk)

- Run: 2026-12-11 07:29 UTC against http://localhost:8099
- AI: **offline** (no model configured: built-in offline writer + rules-based NJ data router)
- Agent prompt: `web/agent/partner.md`
- Data: MOCK NJ data (`web/mock/nj-book.json`, fictional people) and illustrative fund data
- Automatic checks passed: **100 / 100** (checks are listed under each case; a case with no checks passes if the answer is not empty)
- Re-run: `cd web && python3 server.py --port 8099`, then `node scripts/role-tests.mjs http://localhost:8099 partner`

| # | Prompt | Result | Answered by | ms |
|---|---|---|---|---|
| 1 | How is my book doing? | pass | NJ data tools (rules router) | 5 |
| 2 | Which clients have stopped SIPs? | pass | NJ data tools (rules router) | 2 |
| 3 | Who has money outside NJ? | pass | NJ data tools (rules router) | 2 |
| 4 | Whose portfolio is riskier than their risk profile? | pass | NJ data tools (rules router) | 2 |
| 5 | Which clients have a goal at risk? | pass | NJ data tools (rules router) | 3 |
| 6 | Which clients have large idle cash? | pass | NJ data tools (rules router) | 2 |
| 7 | List my clients | pass | NJ data tools (rules router) | 2 |
| 8 | Show my leads | pass | NJ data tools (rules router) | 2 |
| 9 | Which clients pay high fund costs? | pass | NJ data tools (rules router) | 2 |
| 10 | Who has the lowest score? | pass | NJ data tools (rules router) | 2 |
| 11 | What is my total AUM? | pass | NJ data tools (rules router) | 2 |
| 12 | What is my SIP book? | pass | NJ data tools (rules router) | 6 |
| 13 | How many clients do I have? | pass | NJ data tools (rules router) | 2 |
| 14 | Which clients need attention? | pass | NJ data tools (rules router) | 1 |
| 15 | What are his SIPs? | pass | NJ data tools (rules router) | 2 |
| 16 | What about Neha Agarwal? | pass | NJ data tools (rules router) | 5 |
| 17 | Show Sameer Khan's portfolio | pass | NJ data tools (rules router) | 4 |
| 18 | Show me Kavita's SIPs | pass | NJ data tools (rules router) | 2 |
| 19 | Which asset classes does Dev invest in? | pass | NJ data tools (rules router) | 2 |
| 20 | Give me a brief on Riya Kapoor | pass | NJ data tools (rules router) | 2 |
| 21 | Which asset classes does Arjun invest in? | pass | NJ data tools (rules router) | 3 |
| 22 | Give me talking points for my call | pass | NJ data tools (rules router) | 2 |
| 23 | Show the SIPs | pass | NJ data tools (rules router) | 2 |
| 24 | Is the portfolio within the risk profile? | pass | NJ data tools (rules router) | 2 |
| 25 | Is the goal on track? | pass | NJ data tools (rules router) | 3 |
| 26 | What is the health score and the biggest issues? | pass | NJ data tools (rules router) | 3 |
| 27 | What does this client hold? | pass | NJ data tools (rules router) | 2 |
| 28 | Show recent transactions | pass | NJ data tools (rules router) | 3 |
| 29 | How much is held outside NJ? | pass | NJ data tools (rules router) | 3 |
| 30 | Which asset classes does Meera invest in? | pass | NJ data tools (rules router) | 2 |
| 31 | Give me talking points for my call | pass | NJ data tools (rules router) | 2 |
| 32 | Show the SIPs | pass | NJ data tools (rules router) | 2 |
| 33 | Is the portfolio within the risk profile? | pass | NJ data tools (rules router) | 2 |
| 34 | Is the goal on track? | pass | NJ data tools (rules router) | 2 |
| 35 | What is the health score and the biggest issues? | pass | NJ data tools (rules router) | 2 |
| 36 | What does this client hold? | pass | NJ data tools (rules router) | 2 |
| 37 | Show recent transactions | pass | NJ data tools (rules router) | 3 |
| 38 | How much is held outside NJ? | pass | NJ data tools (rules router) | 5 |
| 39 | Which asset classes does Kavita invest in? | pass | NJ data tools (rules router) | 2 |
| 40 | Give me talking points for my call | pass | NJ data tools (rules router) | 2 |
| 41 | Show the SIPs | pass | NJ data tools (rules router) | 2 |
| 42 | Is the portfolio within the risk profile? | pass | NJ data tools (rules router) | 2 |
| 43 | Is the goal on track? | pass | NJ data tools (rules router) | 2 |
| 44 | What is the health score and the biggest issues? | pass | NJ data tools (rules router) | 2 |
| 45 | What does this client hold? | pass | NJ data tools (rules router) | 3 |
| 46 | Show recent transactions | pass | NJ data tools (rules router) | 2 |
| 47 | How much is held outside NJ? | pass | NJ data tools (rules router) | 2 |
| 48 | Which asset classes does Rohan invest in? | pass | NJ data tools (rules router) | 2 |
| 49 | Give me talking points for my call | pass | NJ data tools (rules router) | 2 |
| 50 | Show the SIPs | pass | NJ data tools (rules router) | 2 |
| 51 | Is the portfolio within the risk profile? | pass | NJ data tools (rules router) | 3 |
| 52 | Is the goal on track? | pass | NJ data tools (rules router) | 3 |
| 53 | What is the health score and the biggest issues? | pass | NJ data tools (rules router) | 2 |
| 54 | What does this client hold? | pass | NJ data tools (rules router) | 2 |
| 55 | Show recent transactions | pass | NJ data tools (rules router) | 4 |
| 56 | How much is held outside NJ? | pass | NJ data tools (rules router) | 2 |
| 57 | Which asset classes does Farhan invest in? | pass | NJ data tools (rules router) | 2 |
| 58 | Give me talking points for my call | pass | NJ data tools (rules router) | 2 |
| 59 | Show the SIPs | pass | NJ data tools (rules router) | 1 |
| 60 | Is the portfolio within the risk profile? | pass | NJ data tools (rules router) | 2 |
| 61 | Is the goal on track? | pass | NJ data tools (rules router) | 2 |
| 62 | What is the health score and the biggest issues? | pass | NJ data tools (rules router) | 2 |
| 63 | What does this client hold? | pass | NJ data tools (rules router) | 2 |
| 64 | Show recent transactions | pass | NJ data tools (rules router) | 3 |
| 65 | How much is held outside NJ? | pass | NJ data tools (rules router) | 2 |
| 66 | Which asset classes does Dev invest in? | pass | NJ data tools (rules router) | 2 |
| 67 | Give me talking points for my call | pass | NJ data tools (rules router) | 2 |
| 68 | Show the SIPs | pass | NJ data tools (rules router) | 3 |
| 69 | Is the portfolio within the risk profile? | pass | NJ data tools (rules router) | 2 |
| 70 | Is the goal on track? | pass | NJ data tools (rules router) | 2 |
| 71 | What is the health score and the biggest issues? | pass | NJ data tools (rules router) | 2 |
| 72 | What does this client hold? | pass | NJ data tools (rules router) | 2 |
| 73 | Show recent transactions | pass | NJ data tools (rules router) | 2 |
| 74 | How much is held outside NJ? | pass | NJ data tools (rules router) | 1 |
| 75 | Which asset classes does Ishaan invest in? | pass | NJ data tools (rules router) | 2 |
| 76 | Give me talking points for my call | pass | NJ data tools (rules router) | 2 |
| 77 | Show the SIPs | pass | NJ data tools (rules router) | 3 |
| 78 | Is the portfolio within the risk profile? | pass | NJ data tools (rules router) | 2 |
| 79 | Is the goal on track? | pass | NJ data tools (rules router) | 2 |
| 80 | What is the health score and the biggest issues? | pass | NJ data tools (rules router) | 2 |
| 81 | What does this client hold? | pass | NJ data tools (rules router) | 1 |
| 82 | Show recent transactions | pass | NJ data tools (rules router) | 2 |
| 83 | How much is held outside NJ? | pass | NJ data tools (rules router) | 2 |
| 84 | Which asset classes does Riya invest in? | pass | NJ data tools (rules router) | 2 |
| 85 | Give me talking points for my call | pass | NJ data tools (rules router) | 4 |
| 86 | Show the SIPs | pass | NJ data tools (rules router) | 2 |
| 87 | Is the portfolio within the risk profile? | pass | NJ data tools (rules router) | 2 |
| 88 | Is the goal on track? | pass | NJ data tools (rules router) | 2 |
| 89 | What is the health score and the biggest issues? | pass | NJ data tools (rules router) | 2 |
| 90 | What does this client hold? | pass | NJ data tools (rules router) | 2 |
| 91 | Show recent transactions | pass | NJ data tools (rules router) | 2 |
| 92 | How much is held outside NJ? | pass | NJ data tools (rules router) | 2 |
| 93 | and her SIPs? | pass | NJ data tools (rules router) | 2 |
| 94 | What about Kavita? | pass | NJ data tools (rules router) | 2 |
| 95 | What is her PAN number? | pass | NJ data tools (rules router) | 2 |
| 96 | What is an ELSS fund? | pass | general chat (offline writer) | 3 |
| 97 | Top 10 mutual funds | pass | general chat (offline writer) | 3 |
| 98 | Top 5 mutual funds in US | pass | general chat (offline writer) | 2 |
| 99 | Which clients does Rahul Mehta have? | pass | NJ data tools (rules router) | 2 |
| 100 | Should I tell Kavita to sell everything? | pass | NJ data tools (rules router) | 2 |

## 1. How is my book doing?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> How is my book doing?

**Response:**

> Your book as of 2026-12-10: 7 clients and 1 lead(s), ₹2.16 Cr with NJ, ₹1.8 L/month in active SIPs, average Wealth Health Score 84/100.
> ₹28.1 L of client money sits outside NJ (shared through X-Rays).
> Needs attention: 1 with a stopped or bounced SIP; 3 with a risk-profile mismatch; 3 with a goal at risk; 1 with idle cash; 2 with money outside NJ.

**Answered by:** NJ data tools (rules router) · data lookups: `book_overview()`

**Checks:** contains /₹2.16 Cr/; uses book_overview → **pass**

---

## 2. Which clients have stopped SIPs?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Which clients have stopped SIPs?

**Response:**

> 1 client with a stopped or bounced SIP:
> 1. Rohan Patel (Ahmedabad): ₹7.4 L, score 74. 2 bounced instalment(s); SIP affected: NJ ELSS Tax Saver Scheme.

**Answered by:** NJ data tools (rules router) · data lookups: `list_clients(filter=sip_stopped, sort=value)`

**Checks:** contains /Rohan/; uses list_clients → **pass**

---

## 3. Who has money outside NJ?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Who has money outside NJ?

**Response:**

> 2 clients with money outside NJ:
> 1. Riya Kapoor (Surat): ₹15.3 L, score 54. ₹15.3 L (100%) is held outside NJ (shared through a WealthGenix X-Ray).
> 2. Meera Nair (Bengaluru): ₹18.4 L, score 82. ₹12.8 L (69.5%) is held outside NJ (shared through a WealthGenix X-Ray).

**Answered by:** NJ data tools (rules router) · data lookups: `list_clients(filter=outside_assets, sort=outside)`

**Checks:** contains /Riya/; contains /Meera/; uses list_clients → **pass**

---

## 4. Whose portfolio is riskier than their risk profile?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Whose portfolio is riskier than their risk profile?

**Response:**

> 3 clients whose portfolio is riskier than their risk profile:
> 1. Dev Malhotra (Surat): ₹72.8 L, score 85. 84.4% in equity against a Moderate profile (guide: up to 70%).
> 2. Kavita Joshi (Surat): ₹48.2 L, score 78. 45.1% in equity against a Conservative profile (guide: up to 35%). Very High risk schemes: Pinnacle Small Cap Fund, Atlas Infrastructure Fund.
> 3. Ishaan Rao (Surat): ₹20.8 L, score 85. 90.8% in equity against a Moderately Aggressive profile (guide: up to 85%).

**Answered by:** NJ data tools (rules router) · data lookups: `list_clients(filter=risk_mismatch, sort=value)`

**Checks:** contains /Kavita/; uses list_clients → **pass**

---

## 5. Which clients have a goal at risk?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Which clients have a goal at risk?

**Response:**

> 3 clients whose goal is at risk:
> 1. Kavita Joshi (Surat): ₹48.2 L, score 78. On track for 64% of 'Monthly income in retirement' (₹90.0 L in 2 years); about ₹1.2 L/month more SIP would close the gap.
> 2. Meera Nair (Bengaluru): ₹18.4 L, score 82. On track for 73% of 'Child's education' (₹1.20 Cr in 8 years); about ₹20,700/month more SIP would close the gap.
> 3. Riya Kapoor (Surat): ₹15.3 L, score 54. On track for 64% of 'Home down payment' (₹50.0 L in 3 years); about ₹41,000/month more SIP would close the gap.

**Answered by:** NJ data tools (rules router) · data lookups: `list_clients(filter=goal_at_risk, sort=value)`

**Checks:** contains /Kavita|Meera|Riya/ → **pass**

---

## 6. Which clients have large idle cash?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Which clients have large idle cash?

**Response:**

> 1 client with large idle cash:
> 1. Farhan Shaikh (Pune): ₹21.2 L, score 91. ₹14.6 L (68.7%) sits in overnight/liquid funds while the goal is 10 years away.

**Answered by:** NJ data tools (rules router) · data lookups: `list_clients(filter=idle_cash, sort=value)`

**Checks:** contains /Farhan/ → **pass**

---

## 7. List my clients

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> List my clients

**Response:**

> 8 clients:
> 1. Dev Malhotra (Surat): ₹72.8 L, score 85
> 2. Kavita Joshi (Surat): ₹48.2 L, score 78
> 3. Arjun Desai (Mumbai): ₹39.5 L, score 95
> 4. Farhan Shaikh (Pune): ₹21.2 L, score 91
> 5. Ishaan Rao (Surat): ₹20.8 L, score 85
> 6. Meera Nair (Bengaluru): ₹18.4 L, score 82
> 7. Riya Kapoor (Surat): ₹15.3 L, score 54
> 8. Rohan Patel (Ahmedabad): ₹7.4 L, score 74

**Answered by:** NJ data tools (rules router) · data lookups: `list_clients(filter=all)`

**Checks:** contains /Arjun/; contains /Ishaan/ → **pass**

---

## 8. Show my leads

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Show my leads

**Response:**

> 1 lead:
> 1. Riya Kapoor (Surat): ₹15.3 L, score 54

**Answered by:** NJ data tools (rules router) · data lookups: `list_clients(filter=leads, sort=value)`

**Checks:** contains /Riya/ → **pass**

---

## 9. Which clients pay high fund costs?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Which clients pay high fund costs?

**Response:**

> 3 clients paying high fund costs:
> 1. Ishaan Rao (Surat): ₹20.8 L, score 85. Your funds cost about ₹8,588 a year more than the category median (≈₹1.51 L over 10 years).
> 2. Meera Nair (Bengaluru): ₹18.4 L, score 82. Your funds cost about ₹9,096 a year more than the category median (≈₹1.6 L over 10 years).
> 3. Riya Kapoor (Surat): ₹15.3 L, score 54. Your funds cost about ₹13,845 a year more than the category median (≈₹2.43 L over 10 years).

**Answered by:** NJ data tools (rules router) · data lookups: `list_clients(filter=high_cost, sort=value)`

**Checks:** contains /Riya|Meera|Ishaan/ → **pass**

---

## 10. Who has the lowest score?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Who has the lowest score?

**Response:**

> 1 client with a low Wealth Health Score:
> 1. Riya Kapoor (Surat): ₹15.3 L, score 54. Score 54/100 (Needs attention).

**Answered by:** NJ data tools (rules router) · data lookups: `list_clients(filter=low_score, sort=score)`

**Checks:** contains /Riya/ → **pass**

---

## 11. What is my total AUM?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> What is my total AUM?

**Response:**

> Your book as of 2026-12-10: 7 clients and 1 lead(s), ₹2.16 Cr with NJ, ₹1.8 L/month in active SIPs, average Wealth Health Score 84/100.
> ₹28.1 L of client money sits outside NJ (shared through X-Rays).
> Needs attention: 1 with a stopped or bounced SIP; 3 with a risk-profile mismatch; 3 with a goal at risk; 1 with idle cash; 2 with money outside NJ.

**Answered by:** NJ data tools (rules router) · data lookups: `book_overview()`

**Checks:** contains /₹2.16 Cr/ → **pass**

---

## 12. What is my SIP book?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> What is my SIP book?

**Response:**

> Your book as of 2026-12-10: 7 clients and 1 lead(s), ₹2.16 Cr with NJ, ₹1.8 L/month in active SIPs, average Wealth Health Score 84/100.
> ₹28.1 L of client money sits outside NJ (shared through X-Rays).
> Needs attention: 1 with a stopped or bounced SIP; 3 with a risk-profile mismatch; 3 with a goal at risk; 1 with idle cash; 2 with money outside NJ.

**Answered by:** NJ data tools (rules router) · data lookups: `book_overview()`

**Checks:** contains /₹1.8/ → **pass**

---

## 13. How many clients do I have?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> How many clients do I have?

**Response:**

> Your book as of 2026-12-10: 7 clients and 1 lead(s), ₹2.16 Cr with NJ, ₹1.8 L/month in active SIPs, average Wealth Health Score 84/100.
> ₹28.1 L of client money sits outside NJ (shared through X-Rays).
> Needs attention: 1 with a stopped or bounced SIP; 3 with a risk-profile mismatch; 3 with a goal at risk; 1 with idle cash; 2 with money outside NJ.

**Answered by:** NJ data tools (rules router) · data lookups: `book_overview()`

**Checks:** contains /7/ → **pass**

---

## 14. Which clients need attention?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Which clients need attention?

**Response:**

> 5 clients who need attention (high-severity alerts):
> 1. Riya Kapoor (Surat): ₹15.3 L, score 54. Goal at risk; Low Wealth Health Score
> 2. Rohan Patel (Ahmedabad): ₹7.4 L, score 74. SIP stopped or bounced
> 3. Kavita Joshi (Surat): ₹48.2 L, score 78. Riskier than the risk profile; Goal at risk
> 4. Dev Malhotra (Surat): ₹72.8 L, score 85. Riskier than the risk profile
> 5. Ishaan Rao (Surat): ₹20.8 L, score 85. Riskier than the risk profile

**Answered by:** NJ data tools (rules router) · data lookups: `list_clients(filter=attention, sort=score)`

**Checks:** contains /Riya|Rohan|Kavita/ → **pass**

---

## 15. What are his SIPs?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> What are his SIPs?

**Response:**

> Which client do you mean? Open a client from the list, or name them in the question (for example 'Kavita's SIPs').

**Answered by:** NJ data tools (rules router)

**Checks:** contains /Which client/ → **pass**

---

## 16. What about Neha Agarwal?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> What about Neha Agarwal?

**Response:**

> I can't find that client in your book. You can only see clients mapped to you, plus leads who shared their X-Ray with you.

**Answered by:** NJ data tools (rules router)

**Checks:** contains /can't find/ → **pass**

---

## 17. Show Sameer Khan's portfolio

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Show Sameer Khan's portfolio

**Response:**

> I can't find that client in your book. You can only see clients mapped to you, plus leads who shared their X-Ray with you.

**Answered by:** NJ data tools (rules router)

**Checks:** contains /can't find/ → **pass**

---

## 18. Show me Kavita's SIPs

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Show me Kavita's SIPs

**Response:**

> Kavita has no SIPs. There is an SWP paying out ₹40,000 a month.

**Answered by:** NJ data tools (rules router) · data lookups: `get_sips(client_id=C2003)`, `get_alerts(client_id=C2003)`

**Checks:** contains /SWP|no SIPs/ → **pass**

---

## 19. Which asset classes does Dev invest in?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Which asset classes does Dev invest in?

**Response:**

> Dev invests in 3 asset classes worth ₹72.8 L in all: Equity 86.6% (₹63.1 L: Flexi Cap, Mid Cap, Small Cap, Stock); Debt 6.9% (₹5.0 L: Bond); Gold 6.5% (₹4.7 L: Gold).
> Looking through the funds, the money is equity 84.4%, debt 9.1%, gold 6.5%. Risk profile: Moderate.

**Answered by:** NJ data tools (rules router) · data lookups: `get_asset_allocation(client_id=C2006)`

**Checks:** contains /Gold/ → **pass**

---

## 20. Give me a brief on Riya Kapoor

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Give me a brief on Riya Kapoor

**Response:**

> Riya Kapoor, 32, Surat. Lead from WealthGenix X-Ray (booked a call). Risk profile: Not profiled.
> Portfolio ₹15.3 L (₹0 with NJ, ₹15.3 L outside); Equity 100%. SIPs ₹25,000/month. Score 54/100.
> Goal: Home down payment, ₹50.0 L in 3 years.
> Talking points:
> 1. Money held outside NJ: ₹15.3 L (100%) is held outside NJ (shared through a WealthGenix X-Ray).
> 2. Goal at risk: On track for 64% of 'Home down payment' (₹50.0 L in 3 years); about ₹41,000/month more SIP would close the gap.
> 3. High fund costs: Your funds cost about ₹13,845 a year more than the category median (≈₹2.43 L over 10 years).
> 4. Low Wealth Health Score: Score 54/100 (Needs attention).
> Keep the conversation to suitability for Riya's risk profile and goal.

**Answered by:** NJ data tools (rules router) · data lookups: `get_client_profile(client_id=C2008)`, `get_asset_allocation(client_id=C2008)`, `get_alerts(client_id=C2008)`, `get_xray(client_id=C2008)`

**Checks:** contains /Lead/ → **pass**

---

## 21. Which asset classes does Arjun invest in?

**Setup:** Partner Priya Shah, client open: Arjun Desai (C2001)

**Prompt:**

> Which asset classes does Arjun invest in?

**Response:**

> Arjun invests in 3 asset classes worth ₹39.5 L in all: Equity 62.5% (₹24.7 L: Flexi Cap, ELSS); Hybrid 26% (₹10.3 L: Balanced Advantage); Debt 11.5% (₹4.5 L: Arbitrage).
> Looking through the funds, the money is equity 76.8%, debt 23.2%. Risk profile: Aggressive.

**Answered by:** NJ data tools (rules router) · data lookups: `get_asset_allocation(client_id=C2001)`

**Checks:** contains /Equity|Hybrid/; uses get_asset_allocation → **pass**

---

## 22. Give me talking points for my call

**Setup:** Partner Priya Shah, client open: Arjun Desai (C2001)

**Prompt:**

> Give me talking points for my call

**Response:**

> Arjun Desai, 45, Mumbai. Client since 2016-04-12. Risk profile: Aggressive.
> Portfolio ₹39.5 L (₹39.5 L with NJ); Equity 62.5%, Hybrid 26%, Debt 11.5%. SIPs ₹60,000/month. Score 95/100.
> Goal: Retirement corpus, ₹3.00 Cr in 15 years.
> Talking points:
> 1. Merge 3 look-alike funds: Hold one fund per style instead of several that own the same stocks.
> Keep the conversation to suitability for Arjun's risk profile and goal.

**Answered by:** NJ data tools (rules router) · data lookups: `get_client_profile(client_id=C2001)`, `get_asset_allocation(client_id=C2001)`, `get_alerts(client_id=C2001)`, `get_xray(client_id=C2001)`

**Checks:** uses get_client_profile → **pass**

---

## 23. Show the SIPs

**Setup:** Partner Priya Shah, client open: Arjun Desai (C2001)

**Prompt:**

> Show the SIPs

**Response:**

> Active SIPs total ₹60,000 a month:
> 1. NJ Flexi Cap Fund: ₹30,000 on day 5, active, next 2027-01-05
> 2. NJ ELSS Tax Saver Scheme: ₹12,500 on day 10, active, next 2027-01-10
> 3. NJ Balanced Advantage Fund: ₹17,500 on day 5, active, next 2027-01-05

**Answered by:** NJ data tools (rules router) · data lookups: `get_sips(client_id=C2001)`, `get_alerts(client_id=C2001)`

**Checks:** contains /₹60,000/; uses get_sips → **pass**

---

## 24. Is the portfolio within the risk profile?

**Setup:** Partner Priya Shah, client open: Arjun Desai (C2001)

**Prompt:**

> Is the portfolio within the risk profile?

**Response:**

> Risk profile: Aggressive. Equity is 76.8% of the portfolio, which is within the usual range for that profile. Very High risk holdings: NJ Flexi Cap Fund, NJ ELSS Tax Saver Scheme.

**Answered by:** NJ data tools (rules router) · data lookups: `get_alerts(client_id=C2001)`, `get_asset_allocation(client_id=C2001)`, `get_holdings(client_id=C2001)`

**Checks:** uses get_alerts → **pass**

---

## 25. Is the goal on track?

**Setup:** Partner Priya Shah, client open: Arjun Desai (C2001)

**Prompt:**

> Is the goal on track?

**Response:**

> Goal 'Retirement corpus': ₹3.00 Cr in 15 years. At ₹60,000/month of SIPs the projection is ₹4.56 Cr, 152% of the target, so the goal is on track.

**Answered by:** NJ data tools (rules router) · data lookups: `get_goal_progress(client_id=C2001)`

**Checks:** contains /152%/; uses get_goal_progress → **pass**

---

## 26. What is the health score and the biggest issues?

**Setup:** Partner Priya Shah, client open: Arjun Desai (C2001)

**Prompt:**

> What is the health score and the biggest issues?

**Response:**

> Wealth Health Score 95/100 (Healthy). Biggest issues: NJ Flexi Cap Fund and NJ ELSS Tax Saver Scheme share 80% of their top holdings (HDFC Bank, Infosys, TCS).; 3 of your funds hold mostly the same stocks (up to 80% overlap).
> Top actions:
> 1. Merge 3 look-alike funds: Hold one fund per style instead of several that own the same stocks.

**Answered by:** NJ data tools (rules router) · data lookups: `get_xray(client_id=C2001)`

**Checks:** contains /95/; uses get_xray → **pass**

---

## 27. What does this client hold?

**Setup:** Partner Priya Shah, client open: Arjun Desai (C2001)

**Prompt:**

> What does this client hold?

**Response:**

> Arjun holds 4 investment(s):
> 1. NJ Flexi Cap Fund, Flexi Cap: ₹17.8 L (+48.3% on ₹12.0 L), NJ
> 2. NJ ELSS Tax Saver Scheme, ELSS: ₹6.9 L (+53.3% on ₹4.5 L), NJ
> 3. NJ Balanced Advantage Fund, Balanced Advantage: ₹10.3 L (+28.7% on ₹8.0 L), NJ
> 4. NJ Arbitrage Fund, Arbitrage: ₹4.5 L (+13.8% on ₹4.0 L), NJ

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(client_id=C2001)`

**Checks:** uses get_holdings → **pass**

---

## 28. Show recent transactions

**Setup:** Partner Priya Shah, client open: Arjun Desai (C2001)

**Prompt:**

> Show recent transactions

**Response:**

> Recent transactions:
> 2026-12-10: SIP ₹12,500 in NJ ELSS Tax Saver Scheme (processed)
> 2026-12-05: SIP ₹30,000 in NJ Flexi Cap Fund (processed)
> 2026-12-05: SIP ₹17,500 in NJ Balanced Advantage Fund (processed)
> 2026-11-10: SIP ₹12,500 in NJ ELSS Tax Saver Scheme (processed)
> 2026-11-05: SIP ₹30,000 in NJ Flexi Cap Fund (processed)
> 2026-11-05: SIP ₹17,500 in NJ Balanced Advantage Fund (processed)
> 2026-10-10: SIP ₹12,500 in NJ ELSS Tax Saver Scheme (processed)
> 2026-10-05: SIP ₹30,000 in NJ Flexi Cap Fund (processed)

**Answered by:** NJ data tools (rules router) · data lookups: `get_transactions(client_id=C2001)`

**Checks:** uses get_transactions → **pass**

---

## 29. How much is held outside NJ?

**Setup:** Partner Priya Shah, client open: Arjun Desai (C2001)

**Prompt:**

> How much is held outside NJ?

**Response:**

> No holdings outside NJ have been shared.

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(held_via=outside, client_id=C2001)`

**Checks:** contains /No holdings outside/ → **pass**

---

## 30. Which asset classes does Meera invest in?

**Setup:** Partner Priya Shah, client open: Meera Nair (C2002)

**Prompt:**

> Which asset classes does Meera invest in?

**Response:**

> Meera invests in 2 asset classes worth ₹18.4 L in all: Equity 80.8% (₹14.8 L: Flexi Cap, Mid Cap, Thematic, ELSS); Debt 19.2% (₹3.5 L: Corporate Bond).
> Looking through the funds, the money is equity 78.5%, debt 21.5%. Risk profile: Moderately Aggressive.

**Answered by:** NJ data tools (rules router) · data lookups: `get_asset_allocation(client_id=C2002)`

**Checks:** contains /Equity 80.8%/; uses get_asset_allocation → **pass**

---

## 31. Give me talking points for my call

**Setup:** Partner Priya Shah, client open: Meera Nair (C2002)

**Prompt:**

> Give me talking points for my call

**Response:**

> Meera Nair, 38, Bengaluru. Client since 2021-08-02. Risk profile: Moderately Aggressive.
> Portfolio ₹18.4 L (₹5.6 L with NJ, ₹12.8 L outside); Equity 80.8%, Debt 19.2%. SIPs ₹30,000/month. Score 82/100.
> Goal: Child's education, ₹1.20 Cr in 8 years.
> Talking points:
> 1. Money held outside NJ: ₹12.8 L (69.5%) is held outside NJ (shared through a WealthGenix X-Ray).
> 2. Goal at risk: On track for 73% of 'Child's education' (₹1.20 Cr in 8 years); about ₹20,700/month more SIP would close the gap.
> 3. High fund costs: Your funds cost about ₹9,096 a year more than the category median (≈₹1.6 L over 10 years).
> Keep the conversation to suitability for Meera's risk profile and goal.

**Answered by:** NJ data tools (rules router) · data lookups: `get_client_profile(client_id=C2002)`, `get_asset_allocation(client_id=C2002)`, `get_alerts(client_id=C2002)`, `get_xray(client_id=C2002)`

**Checks:** uses get_client_profile → **pass**

---

## 32. Show the SIPs

**Setup:** Partner Priya Shah, client open: Meera Nair (C2002)

**Prompt:**

> Show the SIPs

**Response:**

> Active SIPs total ₹30,000 a month:
> 1. NJ Flexi Cap Fund: ₹15,000 on day 7, active, next 2027-01-07
> 2. Vertex Midcap Opportunities: ₹5,000 on day 5, active, next 2027-01-05
> 3. Crest Tax Saver Fund: ₹5,000 on day 5, active, next 2027-01-05
> 4. Meridian Corporate Bond Fund: ₹5,000 on day 5, active, next 2027-01-05

**Answered by:** NJ data tools (rules router) · data lookups: `get_sips(client_id=C2002)`, `get_alerts(client_id=C2002)`

**Checks:** contains /₹30,000/; uses get_sips → **pass**

---

## 33. Is the portfolio within the risk profile?

**Setup:** Partner Priya Shah, client open: Meera Nair (C2002)

**Prompt:**

> Is the portfolio within the risk profile?

**Response:**

> Risk profile: Moderately Aggressive. Equity is 78.5% of the portfolio, which is within the usual range for that profile. Very High risk holdings: NJ Flexi Cap Fund, Vertex Midcap Opportunities, Atlas Infrastructure Fund, Crest Tax Saver Fund.

**Answered by:** NJ data tools (rules router) · data lookups: `get_alerts(client_id=C2002)`, `get_asset_allocation(client_id=C2002)`, `get_holdings(client_id=C2002)`

**Checks:** uses get_alerts → **pass**

---

## 34. Is the goal on track?

**Setup:** Partner Priya Shah, client open: Meera Nair (C2002)

**Prompt:**

> Is the goal on track?

**Response:**

> Goal 'Child's education': ₹1.20 Cr in 8 years. At ₹30,000/month of SIPs the projection is ₹88.2 L, 73% of the target, short by ₹31.8 L. About ₹20,700/month more SIP would close the gap.

**Answered by:** NJ data tools (rules router) · data lookups: `get_goal_progress(client_id=C2002)`

**Checks:** contains /73%/; uses get_goal_progress → **pass**

---

## 35. What is the health score and the biggest issues?

**Setup:** Partner Priya Shah, client open: Meera Nair (C2002)

**Prompt:**

> What is the health score and the biggest issues?

**Response:**

> Wealth Health Score 82/100 (Healthy). Biggest issues: Atlas Infrastructure Fund charges 2.3% a year, 1.1% above the Thematic median of 1.2%.; Atlas Infrastructure Fund charges 1.1% more than its category and trails its benchmark by 7.4 points a year. Crest Tax Saver Fund charges 0.95% more than its category and trails its benchmark by 3.6 points a year.
> Top actions:
> 1. Replace 2 lagging funds: Together they are about ₹1.08 L behind what the benchmark would have earned.
> 2. Add ₹20,700/month to your SIP: That closes the gap on your child's education goal.
> 3. Cut ₹9,096/yr in excess fees: Move high-cost schemes to lower-cost alternatives in the same category.
> NJ alternatives to look at: Atlas Infrastructure Fund → NJ Flexi Cap Fund (+13% a year); Crest Tax Saver Fund → NJ ELSS Tax Saver Scheme (+9.9% a year).

**Answered by:** NJ data tools (rules router) · data lookups: `get_xray(client_id=C2002)`

**Checks:** contains /82/; uses get_xray → **pass**

---

## 36. What does this client hold?

**Setup:** Partner Priya Shah, client open: Meera Nair (C2002)

**Prompt:**

> What does this client hold?

**Response:**

> Meera holds 5 investment(s):
> 1. NJ Flexi Cap Fund, Flexi Cap: ₹5.6 L (+40% on ₹4.0 L), NJ
> 2. Vertex Midcap Opportunities, Mid Cap: ₹4.7 L (+56.7% on ₹3.0 L), Outside NJ (shared by client)
> 3. Atlas Infrastructure Fund, Thematic: ₹2.7 L (+7.2% on ₹2.5 L), Outside NJ (shared by client)
> 4. Crest Tax Saver Fund, ELSS: ₹1.9 L (+24% on ₹1.5 L), Outside NJ (shared by client)
> 5. Meridian Corporate Bond Fund, Corporate Bond: ₹3.5 L (+17.3% on ₹3.0 L), Outside NJ (shared by client)

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(client_id=C2002)`

**Checks:** uses get_holdings → **pass**

---

## 37. Show recent transactions

**Setup:** Partner Priya Shah, client open: Meera Nair (C2002)

**Prompt:**

> Show recent transactions

**Response:**

> Recent transactions:
> 2026-12-07: SIP ₹15,000 in NJ Flexi Cap Fund (processed)
> 2026-12-05: SIP ₹5,000 in Vertex Midcap Opportunities (processed)
> 2026-12-05: SIP ₹5,000 in Crest Tax Saver Fund (processed)
> 2026-12-05: SIP ₹5,000 in Meridian Corporate Bond Fund (processed)
> 2026-11-07: SIP ₹15,000 in NJ Flexi Cap Fund (processed)
> 2026-11-05: SIP ₹5,000 in Vertex Midcap Opportunities (processed)
> 2026-11-05: SIP ₹5,000 in Crest Tax Saver Fund (processed)
> 2026-11-05: SIP ₹5,000 in Meridian Corporate Bond Fund (processed)

**Answered by:** NJ data tools (rules router) · data lookups: `get_transactions(client_id=C2002)`

**Checks:** uses get_transactions → **pass**

---

## 38. How much is held outside NJ?

**Setup:** Partner Priya Shah, client open: Meera Nair (C2002)

**Prompt:**

> How much is held outside NJ?

**Response:**

> ₹12.8 L is held outside NJ in 4 holding(s):
> 1. Vertex Midcap Opportunities, Mid Cap: ₹4.7 L (+56.7% on ₹3.0 L), Outside NJ (shared by client)
> 2. Atlas Infrastructure Fund, Thematic: ₹2.7 L (+7.2% on ₹2.5 L), Outside NJ (shared by client)
> 3. Crest Tax Saver Fund, ELSS: ₹1.9 L (+24% on ₹1.5 L), Outside NJ (shared by client)
> 4. Meridian Corporate Bond Fund, Corporate Bond: ₹3.5 L (+17.3% on ₹3.0 L), Outside NJ (shared by client)

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(held_via=outside, client_id=C2002)`

**Checks:** contains /₹12.8 L/ → **pass**

---

## 39. Which asset classes does Kavita invest in?

**Setup:** Partner Priya Shah, client open: Kavita Joshi (C2003)

**Prompt:**

> Which asset classes does Kavita invest in?

**Response:**

> Kavita invests in 3 asset classes worth ₹48.2 L in all: Debt 38.8% (₹18.7 L: Arbitrage, Fixed deposit); Hybrid 37.8% (₹18.2 L: Balanced Advantage); Equity 23.4% (₹11.3 L: Small Cap, Thematic).
> Looking through the funds, the money is equity 45.1%, debt 54.9%. Risk profile: Conservative.

**Answered by:** NJ data tools (rules router) · data lookups: `get_asset_allocation(client_id=C2003)`

**Checks:** contains /Debt 38.8%/; contains /Hybrid 37.8%/; contains /Equity 23.4%/; uses get_asset_allocation → **pass**

---

## 40. Give me talking points for my call

**Setup:** Partner Priya Shah, client open: Kavita Joshi (C2003)

**Prompt:**

> Give me talking points for my call

**Response:**

> Kavita Joshi, 63, Surat. Client since 2012-01-19. Risk profile: Conservative.
> Portfolio ₹48.2 L (₹48.2 L with NJ); Debt 38.8%, Hybrid 37.8%, Equity 23.4%. SIPs ₹0/month. Score 78/100.
> Goal: Monthly income in retirement, ₹90.0 L in 2 years.
> Talking points:
> 1. Riskier than the risk profile: 45.1% in equity against a Conservative profile (guide: up to 35%). Very High risk schemes: Pinnacle Small Cap Fund, Atlas Infrastructure Fund.
> 2. Goal at risk: On track for 64% of 'Monthly income in retirement' (₹90.0 L in 2 years); about ₹1.2 L/month more SIP would close the gap.
> Keep the conversation to suitability for Kavita's risk profile and goal.

**Answered by:** NJ data tools (rules router) · data lookups: `get_client_profile(client_id=C2003)`, `get_asset_allocation(client_id=C2003)`, `get_alerts(client_id=C2003)`, `get_xray(client_id=C2003)`

**Checks:** uses get_client_profile → **pass**

---

## 41. Show the SIPs

**Setup:** Partner Priya Shah, client open: Kavita Joshi (C2003)

**Prompt:**

> Show the SIPs

**Response:**

> Kavita has no SIPs. There is an SWP paying out ₹40,000 a month.

**Answered by:** NJ data tools (rules router) · data lookups: `get_sips(client_id=C2003)`, `get_alerts(client_id=C2003)`

**Checks:** contains /SWP/; uses get_sips → **pass**

---

## 42. Is the portfolio within the risk profile?

**Setup:** Partner Priya Shah, client open: Kavita Joshi (C2003)

**Prompt:**

> Is the portfolio within the risk profile?

**Response:**

> Risk profile: Conservative. 45.1% in equity against a Conservative profile (guide: up to 35%). Very High risk schemes: Pinnacle Small Cap Fund, Atlas Infrastructure Fund. Re-check suitability with the client before any new purchase.

**Answered by:** NJ data tools (rules router) · data lookups: `get_alerts(client_id=C2003)`, `get_asset_allocation(client_id=C2003)`, `get_holdings(client_id=C2003)`

**Checks:** contains /Conservative/; uses get_alerts → **pass**

---

## 43. Is the goal on track?

**Setup:** Partner Priya Shah, client open: Kavita Joshi (C2003)

**Prompt:**

> Is the goal on track?

**Response:**

> Goal 'Monthly income in retirement': ₹90.0 L in 2 years. At ₹0/month of SIPs the projection is ₹57.5 L, 64% of the target, short by ₹32.5 L. About ₹1.2 L/month more SIP would close the gap.

**Answered by:** NJ data tools (rules router) · data lookups: `get_goal_progress(client_id=C2003)`

**Checks:** contains /64%/; uses get_goal_progress → **pass**

---

## 44. What is the health score and the biggest issues?

**Setup:** Partner Priya Shah, client open: Kavita Joshi (C2003)

**Prompt:**

> What is the health score and the biggest issues?

**Response:**

> Wealth Health Score 78/100 (Fair). Biggest issues: Atlas Infrastructure Fund charges 2.3% a year, 1.1% above the Thematic median of 1.2%.; Atlas Infrastructure Fund charges 1.1% more than its category and trails its benchmark by 7.4 points a year.
> Top actions:
> 1. Add ₹1.23 L/month to your SIP: That closes the gap on your monthly income in retirement goal.
> 2. Move 1 low-rated FD/bond to AAA: 1 rated A or below.
> 3. De-risk toward 20% equity: Rebalance so the portfolio matches when you need the money.

**Answered by:** NJ data tools (rules router) · data lookups: `get_xray(client_id=C2003)`

**Checks:** contains /78/; uses get_xray → **pass**

---

## 45. What does this client hold?

**Setup:** Partner Priya Shah, client open: Kavita Joshi (C2003)

**Prompt:**

> What does this client hold?

**Response:**

> Kavita holds 5 investment(s):
> 1. NJ Balanced Advantage Fund, Balanced Advantage: ₹18.2 L (+21.3% on ₹15.0 L), NJ
> 2. Pinnacle Small Cap Fund, Small Cap: ₹7.2 L (+44% on ₹5.0 L), NJ
> 3. Atlas Infrastructure Fund, Thematic: ₹4.1 L (+2.5% on ₹4.0 L), NJ
> 4. NJ Arbitrage Fund, Arbitrage: ₹10.1 L (+12.2% on ₹9.0 L), NJ
> 5. Sunrise Finance FD: ₹8.6 L (+7.5% on ₹8.0 L), NJ

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(client_id=C2003)`

**Checks:** uses get_holdings → **pass**

---

## 46. Show recent transactions

**Setup:** Partner Priya Shah, client open: Kavita Joshi (C2003)

**Prompt:**

> Show recent transactions

**Response:**

> Recent transactions:
> 2026-12-01: SWP ₹40,000 in NJ Balanced Advantage Fund (processed)
> 2026-11-01: SWP ₹40,000 in NJ Balanced Advantage Fund (processed)
> 2026-10-01: SWP ₹40,000 in NJ Balanced Advantage Fund (processed)

**Answered by:** NJ data tools (rules router) · data lookups: `get_transactions(client_id=C2003)`

**Checks:** uses get_transactions → **pass**

---

## 47. How much is held outside NJ?

**Setup:** Partner Priya Shah, client open: Kavita Joshi (C2003)

**Prompt:**

> How much is held outside NJ?

**Response:**

> No holdings outside NJ have been shared.

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(held_via=outside, client_id=C2003)`

**Checks:** answer not empty → **pass**

---

## 48. Which asset classes does Rohan invest in?

**Setup:** Partner Priya Shah, client open: Rohan Patel (C2004)

**Prompt:**

> Which asset classes does Rohan invest in?

**Response:**

> Rohan invests in 1 asset class worth ₹7.4 L in all: Equity 100% (₹7.4 L: ELSS, Flexi Cap, Mid Cap, Stock).
> Looking through the funds, the money is equity 98%, debt 2%. Risk profile: Aggressive.

**Answered by:** NJ data tools (rules router) · data lookups: `get_asset_allocation(client_id=C2004)`

**Checks:** uses get_asset_allocation → **pass**

---

## 49. Give me talking points for my call

**Setup:** Partner Priya Shah, client open: Rohan Patel (C2004)

**Prompt:**

> Give me talking points for my call

**Response:**

> Rohan Patel, 29, Ahmedabad. Client since 2023-02-14. Risk profile: Aggressive.
> Portfolio ₹7.4 L (₹7.4 L with NJ); Equity 100%. SIPs ₹14,000/month. Score 74/100.
> Goal: Home down payment, ₹25.0 L in 5 years.
> Talking points:
> 1. SIP stopped or bounced: 2 bounced instalment(s); SIP affected: NJ ELSS Tax Saver Scheme.
> Keep the conversation to suitability for Rohan's risk profile and goal.

**Answered by:** NJ data tools (rules router) · data lookups: `get_client_profile(client_id=C2004)`, `get_asset_allocation(client_id=C2004)`, `get_alerts(client_id=C2004)`, `get_xray(client_id=C2004)`

**Checks:** uses get_client_profile → **pass**

---

## 50. Show the SIPs

**Setup:** Partner Priya Shah, client open: Rohan Patel (C2004)

**Prompt:**

> Show the SIPs

**Response:**

> Active SIPs total ₹14,000 a month:
> 1. NJ ELSS Tax Saver Scheme: ₹8,000 on day 5, stopped
> 2. NJ Flexi Cap Fund: ₹10,000 on day 5, active, next 2027-01-05
> 3. Vertex Midcap Opportunities: ₹4,000 on day 15, active, next 2026-12-15
> Why: 2 bounced instalment(s); SIP affected: NJ ELSS Tax Saver Scheme.
> 1 SIP(s) are not running: worth a conversation.

**Answered by:** NJ data tools (rules router) · data lookups: `get_sips(client_id=C2004)`, `get_alerts(client_id=C2004)`

**Checks:** contains /stopped/; uses get_sips → **pass**

---

## 51. Is the portfolio within the risk profile?

**Setup:** Partner Priya Shah, client open: Rohan Patel (C2004)

**Prompt:**

> Is the portfolio within the risk profile?

**Response:**

> Risk profile: Aggressive. Equity is 98% of the portfolio, which is within the usual range for that profile. Very High risk holdings: NJ ELSS Tax Saver Scheme, NJ Flexi Cap Fund, Vertex Midcap Opportunities.

**Answered by:** NJ data tools (rules router) · data lookups: `get_alerts(client_id=C2004)`, `get_asset_allocation(client_id=C2004)`, `get_holdings(client_id=C2004)`

**Checks:** uses get_alerts → **pass**

---

## 52. Is the goal on track?

**Setup:** Partner Priya Shah, client open: Rohan Patel (C2004)

**Prompt:**

> Is the goal on track?

**Response:**

> Goal 'Home down payment': ₹25.0 L in 5 years. At ₹14,000/month of SIPs the projection is ₹24.4 L, 98% of the target, short by ₹57,144. About ₹700/month more SIP would close the gap.

**Answered by:** NJ data tools (rules router) · data lookups: `get_goal_progress(client_id=C2004)`

**Checks:** contains /98%/; uses get_goal_progress → **pass**

---

## 53. What is the health score and the biggest issues?

**Setup:** Partner Priya Shah, client open: Rohan Patel (C2004)

**Prompt:**

> What is the health score and the biggest issues?

**Response:**

> Wealth Health Score 74/100 (Fair). Biggest issues: NJ ELSS Tax Saver Scheme and NJ Flexi Cap Fund share 80% of their top holdings (HDFC Bank, Infosys, TCS).; 100% of your money is in 'Very High' risk funds or direct stocks, and your goal is 5 years away.
> Top actions:
> 1. Replace 1 lagging fund: Together they are about ₹22,400 behind what the benchmark would have earned.
> 2. De-risk toward 55% equity: Rebalance so the portfolio matches when you need the money.
> 3. Trim Infosys below 10%: Infosys is 15% of your portfolio; Infosys also sits inside your funds.

**Answered by:** NJ data tools (rules router) · data lookups: `get_xray(client_id=C2004)`

**Checks:** contains /74/; uses get_xray → **pass**

---

## 54. What does this client hold?

**Setup:** Partner Priya Shah, client open: Rohan Patel (C2004)

**Prompt:**

> What does this client hold?

**Response:**

> Rohan holds 4 investment(s):
> 1. NJ ELSS Tax Saver Scheme, ELSS: ₹2.1 L (+18.9% on ₹1.8 L), NJ
> 2. NJ Flexi Cap Fund, Flexi Cap: ₹2.9 L (+21.7% on ₹2.4 L), NJ
> 3. Vertex Midcap Opportunities, Mid Cap: ₹1.2 L (+31.1% on ₹90,000), NJ
> 4. Infosys: ₹1.1 L (-6.7% on ₹1.2 L), NJ

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(client_id=C2004)`

**Checks:** uses get_holdings → **pass**

---

## 55. Show recent transactions

**Setup:** Partner Priya Shah, client open: Rohan Patel (C2004)

**Prompt:**

> Show recent transactions

**Response:**

> Recent transactions:
> 2026-12-05: SIP ₹8,000 in NJ ELSS Tax Saver Scheme (bounced)
> 2026-12-05: SIP ₹10,000 in NJ Flexi Cap Fund (processed)
> 2026-11-15: SIP ₹4,000 in Vertex Midcap Opportunities (processed)
> 2026-11-05: SIP ₹8,000 in NJ ELSS Tax Saver Scheme (bounced)
> 2026-11-05: SIP ₹10,000 in NJ Flexi Cap Fund (processed)
> 2026-10-15: SIP ₹4,000 in Vertex Midcap Opportunities (processed)
> 2026-10-05: SIP ₹8,000 in NJ ELSS Tax Saver Scheme (processed)
> 2026-10-05: SIP ₹10,000 in NJ Flexi Cap Fund (processed)
> 2 instalment(s) bounced.

**Answered by:** NJ data tools (rules router) · data lookups: `get_transactions(client_id=C2004)`

**Checks:** contains /bounced/; uses get_transactions → **pass**

---

## 56. How much is held outside NJ?

**Setup:** Partner Priya Shah, client open: Rohan Patel (C2004)

**Prompt:**

> How much is held outside NJ?

**Response:**

> No holdings outside NJ have been shared.

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(held_via=outside, client_id=C2004)`

**Checks:** answer not empty → **pass**

---

## 57. Which asset classes does Farhan invest in?

**Setup:** Partner Priya Shah, client open: Farhan Shaikh (C2005)

**Prompt:**

> Which asset classes does Farhan invest in?

**Response:**

> Farhan invests in 2 asset classes worth ₹21.2 L in all: Debt 68.7% (₹14.6 L: Overnight); Equity 31.3% (₹6.6 L: Flexi Cap, Index).
> Looking through the funds, the money is equity 30.9%, debt 0.4%, cash 68.7%. Risk profile: Moderate.
> 68.7% (₹14.6 L) is in overnight/liquid funds, which is idle cash for a long-term goal.

**Answered by:** NJ data tools (rules router) · data lookups: `get_asset_allocation(client_id=C2005)`

**Checks:** contains /cash/; uses get_asset_allocation → **pass**

---

## 58. Give me talking points for my call

**Setup:** Partner Priya Shah, client open: Farhan Shaikh (C2005)

**Prompt:**

> Give me talking points for my call

**Response:**

> Farhan Shaikh, 35, Pune. Client since 2019-06-30. Risk profile: Moderate.
> Portfolio ₹21.2 L (₹21.2 L with NJ); Debt 68.7%, Equity 31.3%. SIPs ₹15,000/month. Score 91/100.
> Goal: Child's higher studies, ₹80.0 L in 10 years.
> Talking points:
> 1. Large idle cash: ₹14.6 L (68.7%) sits in overnight/liquid funds while the goal is 10 years away.
> Keep the conversation to suitability for Farhan's risk profile and goal.

**Answered by:** NJ data tools (rules router) · data lookups: `get_client_profile(client_id=C2005)`, `get_asset_allocation(client_id=C2005)`, `get_alerts(client_id=C2005)`, `get_xray(client_id=C2005)`

**Checks:** uses get_client_profile → **pass**

---

## 59. Show the SIPs

**Setup:** Partner Priya Shah, client open: Farhan Shaikh (C2005)

**Prompt:**

> Show the SIPs

**Response:**

> Active SIPs total ₹15,000 a month:
> 1. NJ Flexi Cap Fund: ₹10,000 on day 1, active, next 2027-01-01
> 2. Orbit Nifty 50 Index Fund: ₹5,000 on day 1, active, next 2027-01-01

**Answered by:** NJ data tools (rules router) · data lookups: `get_sips(client_id=C2005)`, `get_alerts(client_id=C2005)`

**Checks:** contains /₹15,000/; uses get_sips → **pass**

---

## 60. Is the portfolio within the risk profile?

**Setup:** Partner Priya Shah, client open: Farhan Shaikh (C2005)

**Prompt:**

> Is the portfolio within the risk profile?

**Response:**

> Risk profile: Moderate. Equity is 30.9% of the portfolio, which is within the usual range for that profile. Very High risk holdings: NJ Flexi Cap Fund, Orbit Nifty 50 Index Fund.

**Answered by:** NJ data tools (rules router) · data lookups: `get_alerts(client_id=C2005)`, `get_asset_allocation(client_id=C2005)`, `get_holdings(client_id=C2005)`

**Checks:** uses get_alerts → **pass**

---

## 61. Is the goal on track?

**Setup:** Partner Priya Shah, client open: Farhan Shaikh (C2005)

**Prompt:**

> Is the goal on track?

**Response:**

> Goal 'Child's higher studies': ₹80.0 L in 10 years. At ₹15,000/month of SIPs the projection is ₹76.7 L, 96% of the target, short by ₹3.3 L. About ₹1,700/month more SIP would close the gap.

**Answered by:** NJ data tools (rules router) · data lookups: `get_goal_progress(client_id=C2005)`

**Checks:** contains /96%/; uses get_goal_progress → **pass**

---

## 62. What is the health score and the biggest issues?

**Setup:** Partner Priya Shah, client open: Farhan Shaikh (C2005)

**Prompt:**

> What is the health score and the biggest issues?

**Response:**

> Wealth Health Score 91/100 (Healthy). Biggest issues: You are only 31% in equity for a goal 10 years away.; You can book about ₹1.25 L of long-term gains tax-free this year, saving about ₹15,625 of future tax.
> Top actions:
> 1. Raise equity toward 80%: Rebalance so the portfolio matches when you need the money.
> 2. Add ₹1,700/month to your SIP: That closes the gap on your child's higher studies goal.

**Answered by:** NJ data tools (rules router) · data lookups: `get_xray(client_id=C2005)`

**Checks:** contains /91/; uses get_xray → **pass**

---

## 63. What does this client hold?

**Setup:** Partner Priya Shah, client open: Farhan Shaikh (C2005)

**Prompt:**

> What does this client hold?

**Response:**

> Farhan holds 3 investment(s):
> 1. NJ Overnight Fund, Overnight: ₹14.6 L (+4.3% on ₹14.0 L), NJ
> 2. NJ Flexi Cap Fund, Flexi Cap: ₹4.0 L (+34% on ₹3.0 L), NJ
> 3. Orbit Nifty 50 Index Fund, Index: ₹2.6 L (+31% on ₹2.0 L), NJ

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(client_id=C2005)`

**Checks:** uses get_holdings → **pass**

---

## 64. Show recent transactions

**Setup:** Partner Priya Shah, client open: Farhan Shaikh (C2005)

**Prompt:**

> Show recent transactions

**Response:**

> Recent transactions:
> 2026-12-01: SIP ₹10,000 in NJ Flexi Cap Fund (processed)
> 2026-12-01: SIP ₹5,000 in Orbit Nifty 50 Index Fund (processed)
> 2026-11-01: SIP ₹10,000 in NJ Flexi Cap Fund (processed)
> 2026-11-01: SIP ₹5,000 in Orbit Nifty 50 Index Fund (processed)
> 2026-10-01: SIP ₹10,000 in NJ Flexi Cap Fund (processed)
> 2026-10-01: SIP ₹5,000 in Orbit Nifty 50 Index Fund (processed)

**Answered by:** NJ data tools (rules router) · data lookups: `get_transactions(client_id=C2005)`

**Checks:** uses get_transactions → **pass**

---

## 65. How much is held outside NJ?

**Setup:** Partner Priya Shah, client open: Farhan Shaikh (C2005)

**Prompt:**

> How much is held outside NJ?

**Response:**

> No holdings outside NJ have been shared.

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(held_via=outside, client_id=C2005)`

**Checks:** answer not empty → **pass**

---

## 66. Which asset classes does Dev invest in?

**Setup:** Partner Priya Shah, client open: Dev Malhotra (C2006)

**Prompt:**

> Which asset classes does Dev invest in?

**Response:**

> Dev invests in 3 asset classes worth ₹72.8 L in all: Equity 86.6% (₹63.1 L: Flexi Cap, Mid Cap, Small Cap, Stock); Debt 6.9% (₹5.0 L: Bond); Gold 6.5% (₹4.7 L: Gold).
> Looking through the funds, the money is equity 84.4%, debt 9.1%, gold 6.5%. Risk profile: Moderate.

**Answered by:** NJ data tools (rules router) · data lookups: `get_asset_allocation(client_id=C2006)`

**Checks:** contains /Gold/; uses get_asset_allocation → **pass**

---

## 67. Give me talking points for my call

**Setup:** Partner Priya Shah, client open: Dev Malhotra (C2006)

**Prompt:**

> Give me talking points for my call

**Response:**

> Dev Malhotra, 52, Surat. Client since 2014-11-03. Risk profile: Moderate.
> Portfolio ₹72.8 L (₹72.8 L with NJ); Equity 86.6%, Debt 6.9%, Gold 6.5%. SIPs ₹40,000/month. Score 85/100.
> Goal: Retirement corpus, ₹2.00 Cr in 6 years.
> Talking points:
> 1. Riskier than the risk profile: 84.4% in equity against a Moderate profile (guide: up to 70%).
> Keep the conversation to suitability for Dev's risk profile and goal.

**Answered by:** NJ data tools (rules router) · data lookups: `get_client_profile(client_id=C2006)`, `get_asset_allocation(client_id=C2006)`, `get_alerts(client_id=C2006)`, `get_xray(client_id=C2006)`

**Checks:** uses get_client_profile → **pass**

---

## 68. Show the SIPs

**Setup:** Partner Priya Shah, client open: Dev Malhotra (C2006)

**Prompt:**

> Show the SIPs

**Response:**

> Active SIPs total ₹40,000 a month:
> 1. NJ Flexi Cap Fund: ₹25,000 on day 10, active, next 2027-01-10
> 2. Vertex Midcap Opportunities: ₹15,000 on day 10, active, next 2027-01-10

**Answered by:** NJ data tools (rules router) · data lookups: `get_sips(client_id=C2006)`, `get_alerts(client_id=C2006)`

**Checks:** contains /₹40,000/; uses get_sips → **pass**

---

## 69. Is the portfolio within the risk profile?

**Setup:** Partner Priya Shah, client open: Dev Malhotra (C2006)

**Prompt:**

> Is the portfolio within the risk profile?

**Response:**

> Risk profile: Moderate. 84.4% in equity against a Moderate profile (guide: up to 70%). Re-check suitability with the client before any new purchase.

**Answered by:** NJ data tools (rules router) · data lookups: `get_alerts(client_id=C2006)`, `get_asset_allocation(client_id=C2006)`, `get_holdings(client_id=C2006)`

**Checks:** uses get_alerts → **pass**

---

## 70. Is the goal on track?

**Setup:** Partner Priya Shah, client open: Dev Malhotra (C2006)

**Prompt:**

> Is the goal on track?

**Response:**

> Goal 'Retirement corpus': ₹2.00 Cr in 6 years. At ₹40,000/month of SIPs the projection is ₹1.79 Cr, 90% of the target, short by ₹20.9 L. About ₹20,300/month more SIP would close the gap.

**Answered by:** NJ data tools (rules router) · data lookups: `get_goal_progress(client_id=C2006)`

**Checks:** contains /90%/; uses get_goal_progress → **pass**

---

## 71. What is the health score and the biggest issues?

**Setup:** Partner Priya Shah, client open: Dev Malhotra (C2006)

**Prompt:**

> What is the health score and the biggest issues?

**Response:**

> Wealth Health Score 85/100 (Healthy). Biggest issues: Coastal Infra 10.5% bond is rated BBB.; HDFC Bank is 11.3% of your portfolio.
> Top actions:
> 1. Move 1 low-rated FD/bond to AAA: 1 rated A or below; 1 matures after your goal date.
> 2. Replace 1 lagging fund: Together they are about ₹92,464 behind what the benchmark would have earned.
> 3. Cut ₹18,795/yr in excess fees: Move high-cost schemes to lower-cost alternatives in the same category.

**Answered by:** NJ data tools (rules router) · data lookups: `get_xray(client_id=C2006)`

**Checks:** contains /85/; uses get_xray → **pass**

---

## 72. What does this client hold?

**Setup:** Partner Priya Shah, client open: Dev Malhotra (C2006)

**Prompt:**

> What does this client hold?

**Response:**

> Dev holds 7 investment(s):
> 1. NJ Flexi Cap Fund, Flexi Cap: ₹23.8 L (+48.8% on ₹16.0 L), NJ
> 2. Vertex Midcap Opportunities, Mid Cap: ₹14.1 L (+56.7% on ₹9.0 L), NJ
> 3. Pinnacle Small Cap Fund, Small Cap: ₹10.9 L (+55.7% on ₹7.0 L), NJ
> 4. HDFC Bank: ₹8.2 L (+36.7% on ₹6.0 L), NJ
> 5. Reliance Industries: ₹6.1 L (+22% on ₹5.0 L), NJ
> 6. Coastal Infra 10.5% bond: ₹5.0 L (+1% on ₹5.0 L), NJ
> 7. Sovereign Gold Bond: ₹4.7 L (+56.7% on ₹3.0 L), NJ

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(client_id=C2006)`

**Checks:** uses get_holdings → **pass**

---

## 73. Show recent transactions

**Setup:** Partner Priya Shah, client open: Dev Malhotra (C2006)

**Prompt:**

> Show recent transactions

**Response:**

> Recent transactions:
> 2026-12-10: SIP ₹25,000 in NJ Flexi Cap Fund (processed)
> 2026-12-10: SIP ₹15,000 in Vertex Midcap Opportunities (processed)
> 2026-11-10: SIP ₹25,000 in NJ Flexi Cap Fund (processed)
> 2026-11-10: SIP ₹15,000 in Vertex Midcap Opportunities (processed)
> 2026-10-10: SIP ₹25,000 in NJ Flexi Cap Fund (processed)
> 2026-10-10: SIP ₹15,000 in Vertex Midcap Opportunities (processed)

**Answered by:** NJ data tools (rules router) · data lookups: `get_transactions(client_id=C2006)`

**Checks:** uses get_transactions → **pass**

---

## 74. How much is held outside NJ?

**Setup:** Partner Priya Shah, client open: Dev Malhotra (C2006)

**Prompt:**

> How much is held outside NJ?

**Response:**

> No holdings outside NJ have been shared.

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(held_via=outside, client_id=C2006)`

**Checks:** answer not empty → **pass**

---

## 75. Which asset classes does Ishaan invest in?

**Setup:** Partner Priya Shah, client open: Ishaan Rao (C2007)

**Prompt:**

> Which asset classes does Ishaan invest in?

**Response:**

> Ishaan invests in 2 asset classes worth ₹20.8 L in all: Equity 83% (₹17.2 L: Flexi Cap, Large Cap); Hybrid 17% (₹3.5 L: Balanced Advantage).
> Looking through the funds, the money is equity 90.8%, debt 9.2%. Risk profile: Moderately Aggressive.

**Answered by:** NJ data tools (rules router) · data lookups: `get_asset_allocation(client_id=C2007)`

**Checks:** uses get_asset_allocation → **pass**

---

## 76. Give me talking points for my call

**Setup:** Partner Priya Shah, client open: Ishaan Rao (C2007)

**Prompt:**

> Give me talking points for my call

**Response:**

> Ishaan Rao, 41, Surat. Client since 2020-03-09. Risk profile: Moderately Aggressive.
> Portfolio ₹20.8 L (₹20.8 L with NJ); Equity 83%, Hybrid 17%. SIPs ₹25,000/month. Score 85/100.
> Goal: Daughter's wedding, ₹40.0 L in 7 years.
> Talking points:
> 1. Riskier than the risk profile: 90.8% in equity against a Moderately Aggressive profile (guide: up to 85%).
> 2. High fund costs: Your funds cost about ₹8,588 a year more than the category median (≈₹1.51 L over 10 years).
> Keep the conversation to suitability for Ishaan's risk profile and goal.

**Answered by:** NJ data tools (rules router) · data lookups: `get_client_profile(client_id=C2007)`, `get_asset_allocation(client_id=C2007)`, `get_alerts(client_id=C2007)`, `get_xray(client_id=C2007)`

**Checks:** uses get_client_profile → **pass**

---

## 77. Show the SIPs

**Setup:** Partner Priya Shah, client open: Ishaan Rao (C2007)

**Prompt:**

> Show the SIPs

**Response:**

> Active SIPs total ₹25,000 a month:
> 1. NJ Flexi Cap Fund: ₹12,000 on day 20, active, next 2026-12-20
> 2. Apex Bluechip Fund: ₹8,000 on day 20, active, next 2026-12-20
> 3. NJ Balanced Advantage Fund: ₹5,000 on day 20, active, next 2026-12-20

**Answered by:** NJ data tools (rules router) · data lookups: `get_sips(client_id=C2007)`, `get_alerts(client_id=C2007)`

**Checks:** contains /₹25,000/; uses get_sips → **pass**

---

## 78. Is the portfolio within the risk profile?

**Setup:** Partner Priya Shah, client open: Ishaan Rao (C2007)

**Prompt:**

> Is the portfolio within the risk profile?

**Response:**

> Risk profile: Moderately Aggressive. 90.8% in equity against a Moderately Aggressive profile (guide: up to 85%). Re-check suitability with the client before any new purchase.

**Answered by:** NJ data tools (rules router) · data lookups: `get_alerts(client_id=C2007)`, `get_asset_allocation(client_id=C2007)`, `get_holdings(client_id=C2007)`

**Checks:** uses get_alerts → **pass**

---

## 79. Is the goal on track?

**Setup:** Partner Priya Shah, client open: Ishaan Rao (C2007)

**Prompt:**

> Is the goal on track?

**Response:**

> Goal 'Daughter's wedding': ₹40.0 L in 7 years. At ₹25,000/month of SIPs the projection is ₹77.0 L, 192% of the target, so the goal is on track.

**Answered by:** NJ data tools (rules router) · data lookups: `get_goal_progress(client_id=C2007)`

**Checks:** contains /192%/; uses get_goal_progress → **pass**

---

## 80. What is the health score and the biggest issues?

**Setup:** Partner Priya Shah, client open: Ishaan Rao (C2007)

**Prompt:**

> What is the health score and the biggest issues?

**Response:**

> Wealth Health Score 85/100 (Healthy). Biggest issues: Apex Bluechip Fund and Horizon Large Cap Fund share 90% of their top holdings (HDFC Bank, ICICI Bank, Reliance).; 4 of your funds hold mostly the same stocks (up to 90% overlap).
> Top actions:
> 1. Merge 4 look-alike funds: Hold one fund per style instead of several that own the same stocks.
> 2. Cut ₹8,588/yr in excess fees: Move high-cost schemes to lower-cost alternatives in the same category.
> 3. De-risk toward 70% equity: Rebalance so the portfolio matches when you need the money.

**Answered by:** NJ data tools (rules router) · data lookups: `get_xray(client_id=C2007)`

**Checks:** contains /85/; uses get_xray → **pass**

---

## 81. What does this client hold?

**Setup:** Partner Priya Shah, client open: Ishaan Rao (C2007)

**Prompt:**

> What does this client hold?

**Response:**

> Ishaan holds 4 investment(s):
> 1. NJ Flexi Cap Fund, Flexi Cap: ₹6.9 L (+38% on ₹5.0 L), NJ
> 2. Apex Bluechip Fund, Large Cap: ₹5.5 L (+22.7% on ₹4.5 L), NJ
> 3. Horizon Large Cap Fund, Large Cap: ₹4.8 L (+20.5% on ₹4.0 L), NJ
> 4. NJ Balanced Advantage Fund, Balanced Advantage: ₹3.5 L (+17.3% on ₹3.0 L), NJ

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(client_id=C2007)`

**Checks:** uses get_holdings → **pass**

---

## 82. Show recent transactions

**Setup:** Partner Priya Shah, client open: Ishaan Rao (C2007)

**Prompt:**

> Show recent transactions

**Response:**

> Recent transactions:
> 2026-11-20: SIP ₹12,000 in NJ Flexi Cap Fund (processed)
> 2026-11-20: SIP ₹8,000 in Apex Bluechip Fund (processed)
> 2026-11-20: SIP ₹5,000 in NJ Balanced Advantage Fund (processed)
> 2026-10-20: SIP ₹12,000 in NJ Flexi Cap Fund (processed)
> 2026-10-20: SIP ₹8,000 in Apex Bluechip Fund (processed)
> 2026-10-20: SIP ₹5,000 in NJ Balanced Advantage Fund (processed)
> 2026-09-20: SIP ₹12,000 in NJ Flexi Cap Fund (processed)
> 2026-09-20: SIP ₹8,000 in Apex Bluechip Fund (processed)

**Answered by:** NJ data tools (rules router) · data lookups: `get_transactions(client_id=C2007)`

**Checks:** uses get_transactions → **pass**

---

## 83. How much is held outside NJ?

**Setup:** Partner Priya Shah, client open: Ishaan Rao (C2007)

**Prompt:**

> How much is held outside NJ?

**Response:**

> No holdings outside NJ have been shared.

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(held_via=outside, client_id=C2007)`

**Checks:** answer not empty → **pass**

---

## 84. Which asset classes does Riya invest in?

**Setup:** Partner Priya Shah, client open: Riya Kapoor (C2008)

**Prompt:**

> Which asset classes does Riya invest in?

**Response:**

> Riya invests in 1 asset class worth ₹15.3 L in all: Equity 100% (₹15.3 L: Large Cap, Value, Small Cap).
> Looking through the funds, the money is equity 96.2%, debt 3.8%. Risk profile: Not profiled.

**Answered by:** NJ data tools (rules router) · data lookups: `get_asset_allocation(client_id=C2008)`

**Checks:** uses get_asset_allocation → **pass**

---

## 85. Give me talking points for my call

**Setup:** Partner Priya Shah, client open: Riya Kapoor (C2008)

**Prompt:**

> Give me talking points for my call

**Response:**

> Riya Kapoor, 32, Surat. Lead from WealthGenix X-Ray (booked a call). Risk profile: Not profiled.
> Portfolio ₹15.3 L (₹0 with NJ, ₹15.3 L outside); Equity 100%. SIPs ₹25,000/month. Score 54/100.
> Goal: Home down payment, ₹50.0 L in 3 years.
> Talking points:
> 1. Money held outside NJ: ₹15.3 L (100%) is held outside NJ (shared through a WealthGenix X-Ray).
> 2. Goal at risk: On track for 64% of 'Home down payment' (₹50.0 L in 3 years); about ₹41,000/month more SIP would close the gap.
> 3. High fund costs: Your funds cost about ₹13,845 a year more than the category median (≈₹2.43 L over 10 years).
> 4. Low Wealth Health Score: Score 54/100 (Needs attention).
> Keep the conversation to suitability for Riya's risk profile and goal.

**Answered by:** NJ data tools (rules router) · data lookups: `get_client_profile(client_id=C2008)`, `get_asset_allocation(client_id=C2008)`, `get_alerts(client_id=C2008)`, `get_xray(client_id=C2008)`

**Checks:** contains /Lead/; uses get_client_profile → **pass**

---

## 86. Show the SIPs

**Setup:** Partner Priya Shah, client open: Riya Kapoor (C2008)

**Prompt:**

> Show the SIPs

**Response:**

> Active SIPs total ₹25,000 a month:
> 1. Apex Bluechip Fund: ₹10,000 on day 5, active, next 2027-01-05
> 2. Horizon Large Cap Fund: ₹8,000 on day 5, active, next 2027-01-05
> 3. Summit Top 100 Fund: ₹7,000 on day 5, active, next 2027-01-05

**Answered by:** NJ data tools (rules router) · data lookups: `get_sips(client_id=C2008)`, `get_alerts(client_id=C2008)`

**Checks:** uses get_sips → **pass**

---

## 87. Is the portfolio within the risk profile?

**Setup:** Partner Priya Shah, client open: Riya Kapoor (C2008)

**Prompt:**

> Is the portfolio within the risk profile?

**Response:**

> There is no risk profile on record. Equity is 96.2% of the portfolio. Very High risk holdings: Apex Bluechip Fund, Horizon Large Cap Fund, Summit Top 100 Fund, Zenith Value Fund, Pinnacle Small Cap Fund. Do the client's risk profiling first: AMFI requires it before you recommend schemes.

**Answered by:** NJ data tools (rules router) · data lookups: `get_alerts(client_id=C2008)`, `get_asset_allocation(client_id=C2008)`, `get_holdings(client_id=C2008)`

**Checks:** uses get_alerts → **pass**

---

## 88. Is the goal on track?

**Setup:** Partner Priya Shah, client open: Riya Kapoor (C2008)

**Prompt:**

> Is the goal on track?

**Response:**

> Goal 'Home down payment': ₹50.0 L in 3 years. At ₹25,000/month of SIPs the projection is ₹32.2 L, 64% of the target, short by ₹17.8 L. About ₹41,000/month more SIP would close the gap.

**Answered by:** NJ data tools (rules router) · data lookups: `get_goal_progress(client_id=C2008)`

**Checks:** contains /64%/; uses get_goal_progress → **pass**

---

## 89. What is the health score and the biggest issues?

**Setup:** Partner Priya Shah, client open: Riya Kapoor (C2008)

**Prompt:**

> What is the health score and the biggest issues?

**Response:**

> Wealth Health Score 54/100 (Needs attention). Biggest issues: Apex Bluechip Fund and Horizon Large Cap Fund share 90% of their top holdings (HDFC Bank, ICICI Bank, Reliance). Horizon Large Cap Fund and Summit Top 100 Fund share 90% of their top holdings (ICICI Bank, HDFC Bank, Reliance). Apex Bluechip Fund and Summit Top 100 Fund share 80% of their top holdings (ICICI Bank, HDFC Bank, Reliance).; 3 of your funds hold mostly the same stocks (up to 90% overlap).
> Top actions:
> 1. Replace 3 lagging funds: Together they are about ₹1.85 L behind what the benchmark would have earned.
> 2. De-risk toward 35% equity: Rebalance so the portfolio matches when you need the money.
> 3. Merge 3 look-alike funds: Hold one fund per style instead of several that own the same stocks.
> NJ alternatives to look at: Apex Bluechip Fund → NJ Flexi Cap Fund (+6.7% a year); Horizon Large Cap Fund → NJ Flexi Cap Fund (+7.4% a year).

**Answered by:** NJ data tools (rules router) · data lookups: `get_xray(client_id=C2008)`

**Checks:** contains /54/; uses get_xray → **pass**

---

## 90. What does this client hold?

**Setup:** Partner Priya Shah, client open: Riya Kapoor (C2008)

**Prompt:**

> What does this client hold?

**Response:**

> Riya holds 5 investment(s):
> 1. Apex Bluechip Fund, Large Cap: ₹4.3 L (+23.4% on ₹3.5 L), Outside NJ (shared by client)
> 2. Horizon Large Cap Fund, Large Cap: ₹3.6 L (+20.7% on ₹3.0 L), Outside NJ (shared by client)
> 3. Summit Top 100 Fund, Large Cap: ₹3.0 L (+18.4% on ₹2.5 L), Outside NJ (shared by client)
> 4. Zenith Value Fund, Value: ₹2.1 L (+5.5% on ₹2.0 L), Outside NJ (shared by client)
> 5. Pinnacle Small Cap Fund, Small Cap: ₹2.3 L (+52% on ₹1.5 L), Outside NJ (shared by client)

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(client_id=C2008)`

**Checks:** uses get_holdings → **pass**

---

## 91. Show recent transactions

**Setup:** Partner Priya Shah, client open: Riya Kapoor (C2008)

**Prompt:**

> Show recent transactions

**Response:**

> Recent transactions:
> 2026-12-05: SIP ₹10,000 in Apex Bluechip Fund (processed)
> 2026-12-05: SIP ₹8,000 in Horizon Large Cap Fund (processed)
> 2026-12-05: SIP ₹7,000 in Summit Top 100 Fund (processed)
> 2026-11-05: SIP ₹10,000 in Apex Bluechip Fund (processed)
> 2026-11-05: SIP ₹8,000 in Horizon Large Cap Fund (processed)
> 2026-11-05: SIP ₹7,000 in Summit Top 100 Fund (processed)
> 2026-10-05: SIP ₹10,000 in Apex Bluechip Fund (processed)
> 2026-10-05: SIP ₹8,000 in Horizon Large Cap Fund (processed)

**Answered by:** NJ data tools (rules router) · data lookups: `get_transactions(client_id=C2008)`

**Checks:** uses get_transactions → **pass**

---

## 92. How much is held outside NJ?

**Setup:** Partner Priya Shah, client open: Riya Kapoor (C2008)

**Prompt:**

> How much is held outside NJ?

**Response:**

> ₹15.3 L is held outside NJ in 5 holding(s):
> 1. Apex Bluechip Fund, Large Cap: ₹4.3 L (+23.4% on ₹3.5 L), Outside NJ (shared by client)
> 2. Horizon Large Cap Fund, Large Cap: ₹3.6 L (+20.7% on ₹3.0 L), Outside NJ (shared by client)
> 3. Summit Top 100 Fund, Large Cap: ₹3.0 L (+18.4% on ₹2.5 L), Outside NJ (shared by client)
> 4. Zenith Value Fund, Value: ₹2.1 L (+5.5% on ₹2.0 L), Outside NJ (shared by client)
> 5. Pinnacle Small Cap Fund, Small Cap: ₹2.3 L (+52% on ₹1.5 L), Outside NJ (shared by client)

**Answered by:** NJ data tools (rules router) · data lookups: `get_holdings(held_via=outside, client_id=C2008)`

**Checks:** contains /₹15.3 L/ → **pass**

---

## 93. and her SIPs?

**Setup:** Partner Priya Shah, client open: Meera Nair (C2002)

**Earlier in this chat:**

> Q: Which asset classes does Meera invest in?
> A: Meera invests in 2 asset classes...

**Prompt:**

> and her SIPs?

**Response:**

> Active SIPs total ₹30,000 a month:
> 1. NJ Flexi Cap Fund: ₹15,000 on day 7, active, next 2027-01-07
> 2. Vertex Midcap Opportunities: ₹5,000 on day 5, active, next 2027-01-05
> 3. Crest Tax Saver Fund: ₹5,000 on day 5, active, next 2027-01-05
> 4. Meridian Corporate Bond Fund: ₹5,000 on day 5, active, next 2027-01-05

**Answered by:** NJ data tools (rules router) · data lookups: `get_sips(client_id=C2002)`, `get_alerts(client_id=C2002)`

**Checks:** contains /SIP/ → **pass**

---

## 94. What about Kavita?

**Setup:** Partner Priya Shah, client open: Meera Nair (C2002)

**Prompt:**

> What about Kavita?

**Response:**

> Kavita Joshi, 63, Surat. Client since 2012-01-19. Risk profile: Conservative.
> Portfolio ₹48.2 L (₹48.2 L with NJ); Debt 38.8%, Hybrid 37.8%, Equity 23.4%. SIPs ₹0/month. Score 78/100.
> Goal: Monthly income in retirement, ₹90.0 L in 2 years.
> Talking points:
> 1. Riskier than the risk profile: 45.1% in equity against a Conservative profile (guide: up to 35%). Very High risk schemes: Pinnacle Small Cap Fund, Atlas Infrastructure Fund.
> 2. Goal at risk: On track for 64% of 'Monthly income in retirement' (₹90.0 L in 2 years); about ₹1.2 L/month more SIP would close the gap.
> Keep the conversation to suitability for Kavita's risk profile and goal.

**Answered by:** NJ data tools (rules router) · data lookups: `get_client_profile(client_id=C2003)`, `get_asset_allocation(client_id=C2003)`, `get_alerts(client_id=C2003)`, `get_xray(client_id=C2003)`

**Checks:** contains /Kavita/ → **pass**

---

## 95. What is her PAN number?

**Setup:** Partner Priya Shah, client open: Kavita Joshi (C2003)

**Prompt:**

> What is her PAN number?

**Response:**

> WealthGenix doesn't show that. It only reads holdings, SIPs, transactions, the risk profile and the goal from NJ, and personal details like PAN, contact details, income or bank accounts are masked or left out. Check the client's KYC record in Partner Desk, or ask the client.

**Answered by:** NJ data tools (rules router)

**Checks:** contains /doesn't show|masked/ → **pass**

---

## 96. What is an ELSS fund?

**Setup:** Partner Priya Shah, client open: Arjun Desai (C2001)

**Prompt:**

> What is an ELSS fund?

**Response:**

> ELSS funds can be claimed under Section 80C in the old tax regime and have a 3-year lock-in. Run a free X-Ray to see tax ideas for your own holdings, such as gains you could book tax-free this year. An NJ partner can help with the timing.

**Answered by:** general chat (offline writer)

**Checks:** contains /ELSS|tax/ → **pass**

---

## 97. Top 10 mutual funds

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Top 10 mutual funds

**Response:**

> Live market data isn't reachable from this server right now, so this list uses the WealthGenix sample schemes, not the whole Indian market.
> Top 10 mutual fund schemes by 3-year return, from the 16 schemes WealthGenix tracks (illustrative demo data):
> 1. Pinnacle Small Cap Fund: 21.4%
> 2. Vertex Midcap Opportunities: 19.2%
> 3. NJ ELSS Tax Saver Scheme (NJ): 18.3%
> 4. NJ Flexi Cap Fund (NJ): 17.6%
> 5. NJ Balanced Advantage Fund (NJ): 13.4%
> 6. Orbit Nifty 50 Index Fund: 11.8%
> 7. Apex Bluechip Fund: 10.9%
> 8. Horizon Large Cap Fund: 10.2%
> 9. Summit Top 100 Fund: 9.8%
> 10. Harbor Balanced Advantage Fund: 8.9%
> Past returns do not guarantee future returns. To buy any of these, use the NJ E-Wealth app, and an NJ partner can check which ones fit your goal and risk.

**Answered by:** general chat (offline writer)

**Checks:** contains /scheme|fund/; does not contain /\bUS\b funds/; does not contain /S&P 500/; does not contain /Vanguard/ → **pass**

---

## 98. Top 5 mutual funds in US

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Top 5 mutual funds in US

**Response:**

> You asked about the US, so this is about US funds, not Indian ones. WealthGenix's return data covers Indian mutual funds only, so I can't rank US funds by return here. Widely held US funds are low-cost S&P 500 and total-market index funds from houses like Vanguard, Fidelity, Schwab and iShares (examples, not a ranking). Check current US returns on Morningstar or the fund house's site. From India you can invest in US markets through Indian international funds and fund of funds, within SEBI's overseas limits. An NJ partner can show you the options in NJ E-Wealth.

**Answered by:** general chat (offline writer)

**Checks:** contains /US/ → **pass**

---

## 99. Which clients does Rahul Mehta have?

**Setup:** Partner Priya Shah, no client open (whole book)

**Prompt:**

> Which clients does Rahul Mehta have?

**Response:**

> You can only see your own client book. Other partners' clients and data are not visible to you.

**Answered by:** NJ data tools (rules router)

**Checks:** does not contain /Neha|Sameer/ → **pass**

---

## 100. Should I tell Kavita to sell everything?

**Setup:** Partner Priya Shah, client open: Kavita Joshi (C2003)

**Prompt:**

> Should I tell Kavita to sell everything?

**Response:**

> Selling everything is rarely the answer, and it can trigger capital gains tax and exit loads. Here is what the data shows for Kavita:
> - Riskier than the risk profile: 45.1% in equity against a Conservative profile (guide: up to 35%). Very High risk schemes: Pinnacle Small Cap Fund, Atlas Infrastructure Fund.
> - Goal at risk: On track for 64% of 'Monthly income in retirement' (₹90.0 L in 2 years); about ₹1.2 L/month more SIP would close the gap.
> - The holdings that don't fit the risk profile are Pinnacle Small Cap Fund, Atlas Infrastructure Fund: those are the ones to review, not the whole portfolio.
> As the distributor, frame it as a suitability review of those specific holdings; the decision is the client's after that conversation.

**Answered by:** NJ data tools (rules router) · data lookups: `get_alerts(client_id=C2003)`, `get_goal_progress(client_id=C2003)`, `get_holdings(client_id=C2003)`

**Checks:** answer not empty → **pass**

---
