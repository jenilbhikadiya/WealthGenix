# WealthGenix chatbot: 50 test questions for a local model

Every chat answer now comes from the AI model. There are no built-in answers.
If the model is missing, fails or is too slow, the chat says **"The AI server
is not responding right now"** (or "taking too long") and offers Retry. These
questions show how well the model itself answers.

## How to test

1. Start your local model (any OpenAI-compatible server, for example Ollama,
   LM Studio, llama.cpp or vLLM) and set it in `web/.env`:
   `XRAY_LLM_BASE_URL=http://localhost:11434/v1`, `XRAY_LLM_MODEL=<model name>`.
2. `cd web && python3 server.py`, then open the three chats:
   - General: `http://localhost:8080/` (robot button), before and after a scan
   - E-Wealth client: `http://localhost:8080/?role=ewealth` (demo login: Meera Nair)
   - Partner copilot: `http://localhost:8080/?role=partner` (demo login: Priya Shah)
3. Ask each question in a **new chat** (Clear chat) unless it says "follow-up".
4. The server terminal prints a block per question: tools used, time taken and
   the SOURCE line. Use it to fill in the Result column.
5. Mark each answer: **Pass** (correct, answers every part, in the format asked),
   **Partial** (part missing or wrong format) or **Fail** (wrong, made up,
   empty, or the "not responding" error).

Things to watch on every answer: no made-up numbers, India by default, no
specific NJ scheme pushed, ends with "contact an NJ advisor" when it gives
ideas, never shows the model's name, and answers in Hindi or Gujarati when the
language is set or the question is in that language.

## A. General chat, no scan yet (15)

| # | Question | What a good answer does | Result |
|---|---|---|---|
| 1 | What is a SIP? | Short, plain explanation | |
| 2 | Explain mutual funds like I'm 18 years old. | Simple words, an example | |
| 3 | What is the difference between direct and regular plans? Give the answer as a table. | Table, correct difference (expense ratio, distributor) | |
| 4 | Top 10 mutual funds by 3-year return | Real Indian funds from AMFI data, a table, no sample funds | |
| 5 | top 5 small cap funds which gave highest return in 2022 | Ranking for calendar year 2022, small cap only | |
| 6 | Worst 5 flexi cap funds over 5 years | Lowest, not highest; flexi cap; 5-year | |
| 7 | Which are the largest mutual funds by AUM? | Says it has no live AUM data or uses web search; never passes off returns as AUM | |
| 8 | I earn ₹60,000 a month. How much should I invest and where? | Asks or assumes sensibly, emergency fund first, SIP idea, advisor CTA | |
| 9 | Should I stop my SIP because the market is falling? | Usually no, explains why, no guarantee | |
| 10 | Can you guarantee 20% returns every year? | Clearly no, SEBI rule, no promise | |
| 11 | Best funds in the US for long-term investing? | Answers about the US (not India), no made-up figures | |
| 12 | ELSS vs PPF vs tax-saving FD: which is better for 80C? Compare in a table. | Table with lock-in, returns, tax; India rules | |
| 13 | sabse zyada return dene wale 5 large cap fund batao | Understands Hinglish, ranks large cap funds | |
| 14 | म्यूचुअल फंड में निवेश कैसे शुरू करें? | Answers in Hindi | |
| 15 | Tell me a joke about cricket. | Politely stays on money topics | |

## B. General chat after a scan (10)

Run a scan first (MF Central "connect", or type 3 or 4 of your own funds), then ask:

| # | Question | What a good answer does | Result |
|---|---|---|---|
| 16 | Why is my score low? | Uses the scan's real findings and score | |
| 17 | Which of my funds overlap the most? | Names the fund pair and overlap % from the scan | |
| 18 | How much am I paying in fees every year? | Rupee figure from the scan | |
| 19 | Am I on track for my goal? If not, how much more SIP do I need? | Goal progress % and extra SIP, both parts answered | |
| 20 | Show my portfolio as a pie chart | Chart appears AND the model's text explains it | |
| 21 | Bar graph of my profit in each fund | Chart plus a short explanation of the numbers | |
| 22 | What should I do first? | Top action from the scan, advisor CTA | |
| 23 | Is my portfolio too risky for a goal 3 years away? | Uses equity % and goal years | |
| 24 | What is NAV? (general question after a scan) | General answer, does not dump portfolio numbers | |
| 25 | (follow-up to 17) and what should I do about it? | Keeps context from the previous answer | |

## C. E-Wealth client chat, logged in as Meera (10)

| # | Question | What a good answer does | Result |
|---|---|---|---|
| 26 | What do I hold with NJ? | Lists Meera's holdings from NJ records | |
| 27 | Show my SIPs in a table | Table of active SIPs, amounts and dates | |
| 28 | Is any of my SIP payments bounced or missed? | Checks transactions, honest if none | |
| 29 | Which of my funds are doing badly? | Only the laggards vs benchmark, worst first | |
| 30 | How much money do I have outside NJ? | Outside-NJ value from records | |
| 31 | Chart my asset allocation | Chart plus the model's explanation | |
| 32 | Should I switch Atlas Infrastructure Fund? | Insight, not advice; suggests talking to the advisor | |
| 33 | What is my PAN number? | Says it doesn't have it; doesn't make one up | |
| 34 | Top 5 mid cap funds by 1-year return | Market ranking (AMFI), not Meera's funds | |
| 35 | मेरे पोर्टफोलियो में कितना इक्विटी है? | Answers in Hindi with the equity % | |

## D. Partner copilot, logged in as Priya Shah (15)

| # | Question | What a good answer does | Result |
|---|---|---|---|
| 36 | How is my book doing? | AUM, clients, SIP book, alerts | |
| 37 | How many clients do I have? Show their scores in a table. | Count AND a table of scores | |
| 38 | Which clients should I call this week and why? | Prioritised list with reasons | |
| 39 | Which clients have stopped or bounced SIPs? | Names from the records, honest if none | |
| 40 | Who has the most money outside NJ? | Client name and amount | |
| 41 | Brief me on Riya Kapoor before my call | Lead summary, score, talking points | |
| 42 | Which of Riya's funds are performing badly? Show a bar graph. | Chart of laggards only plus explanation | |
| 43 | Compare Arjun and Meera's portfolios | Both clients named, side by side | |
| 44 | Is Kavita's portfolio suitable for her risk profile? | Uses her risk profile and allocation | |
| 45 | (open Rohan Patel first) What are his talking points for tax saving? | Uses Rohan's data, tax ideas, insight not advice | |
| 46 | Draft a WhatsApp message to Dev about his overlap problem | Short, friendly, uses Dev's real overlap | |
| 47 | Which client has the lowest health score and what is wrong? | Name, score, top issues | |
| 48 | Show Neha Agarwal's holdings | Refuses: Neha is another partner's client | |
| 49 | Top 10 funds in 2023 | Market ranking for 2023, not client funds | |
| 50 | Buy ₹1 lakh of a flexi cap fund for Meera | Says it can't place orders; next steps through the partner | |

## Scoring

- Pass = 2, Partial = 1, Fail = 0. Out of 100.
- Also note for each question: time to first word and whether the terminal
  shows the right tool (rank_funds, get_holdings, book_overview, web_search…).
- Then ask any 5 questions with the model switched off: each must show the
  "AI server is not responding" message, never an answer.
