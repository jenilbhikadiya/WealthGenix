# Partner Copilot answers what was asked (PR #51, 16 Dec 2026)

jenil: "Sometimes I think my model is not thinking at all; it should think and then verify what output it should give."

Screenshots: Partner Copilot with no model connected (the built-in rules engine, which answered both of jenil's screenshots), mock NJ data. `before-*` = main before PR #51, `after-*` = after.

| File | Question | Before | After |
|---|---|---|---|
| `*-book-scores-table.jpg` | how many clients do I have and show me their scores in tabular format | book summary paragraph, no scores, no table | count + one row per client with score, lowest first |
| `*-riya-bad-performance-chart.jpg` | show bar graph for riyas bad performance scheme pls | every fund's CAGR, titled "Your yearly return" | only the 3 funds trailing their benchmark, fund vs benchmark, worst first, "Riya's funds …" |
| `*-riya-bad-funds-text.jpg` | which of Riya's funds are performing badly? | general chat (no NJ data) | table of the 3 laggards vs benchmark |
| `*-riya-two-part-question.jpg` | show the SIPs and is the goal on track? | SIPs only | SIPs and the goal |

With a model connected, the same checklist of what the question asks for goes to the model, the answer is checked against it and rewritten once if a part or the format is missing, and Qwen3 thinks first only on multi-part / format questions (`XRAY_LLM_THINKING=auto`). Tested with a mock model; not yet on the real Qwen.
