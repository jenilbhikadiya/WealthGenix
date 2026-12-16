# Top funds by year, and every question to the model (PR #53)

jenil asked "pls provide top 10 which provided highest returns in year 2022" and got the generic built-in reply (`before-generic-reply.jpg`).

- `after-model-2022-table.jpg`: with a model, it calls `rank_funds` with year 2022 and answers with a table.
- `after-model-future-year.jpg`: "funds that gave max returns in 2030" gets an honest "hasn't happened yet".
- `after-model-stocks-web-search.jpg`: "top 10 stocks in 2022" goes to web search, not the fund ranking.
- `after-no-model-2022-table.jpg`: with no model, the built-in answer still ranks 2022 and is tagged "Built-in answer · AI model not connected".
- `after-no-model-stocks.jpg`: with no model, a stock question says live data isn't available instead of a generic reply.

Test data only: a mock AMFI feed (made-up schemes such as "Mockwell", "Testline"), a mock search engine and a mock model (its answers start with "AGENT"). Not real returns.
