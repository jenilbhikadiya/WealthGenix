# Structured chat answers (14 December)

jenil: "suggest top 10 scheme in india with largest aum" came back as one small
paragraph. Chat answers are now lists and tables in all three roles (General,
E-Wealth, Partner copilot), in English, Hindi and Gujarati, while streaming too.

| Before | After |
|---|---|
| before-aum-question.jpg: the AUM question got the "can't rank by return" paragraph | after-aum-no-live-data.jpg: honest "no live AUM data" answer with where to check (no model / no web search) |
| before-model-table-flattened.jpg: a model's table and bullets flattened into text with raw pipes | after-aum-web-results.jpg, -dark, -mobile: the same answer as a table and bullets |
| before-top-funds.jpg: ranking as plain lines | after-top-funds-table.jpg, after-top-funds-hindi.jpg: ranking as a table |
| before-partner-model-table.jpg: Partner copilot, the model's table shown as raw pipes | after-partner-aum.jpg: the same answer as a table |

Also: after-start-investing.jpg, after-ewealth-start-gu.jpg (quick answer as numbered steps),
after-partner-asset-classes.jpg (one asset class per line, was one run-on sentence), after-ewealth-aum.jpg.

Test data: the AUM table comes from the mock model (`web/tests/mock_llm.py PORT md`)
and the top-funds ranking from a test fixture, so the scheme names and figures are
made up. The real answers use live web search results (AUM) and AMFI NAVs (returns).
