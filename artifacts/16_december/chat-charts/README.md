# Charts in the chat (16 December 2026)

Any of the three chats (Ask WealthGenix, E-Wealth, Partner Copilot) draws a chart when asked,
e.g. "bar graph of my profit each year 2020-2026". Code: `web/js/chatcharts.js`.

- Numbers come from the scan, NJ records (mock) or AMFI data. The AI model never makes them up.
- Types: bar, horizontal bar, line, area, pie, donut. Other types (radar, candlestick, heatmap...) get
  "Sorry, I can't draw a radar chart here yet. Here's the same data as a bar chart instead."
- A type that doesn't suit the data (pie of yearly profit, pie of returns) gets the reason and the right chart.
- Data we don't have (share prices, inflation...), no scan yet, or AMFI unreachable: a clear message,
  no chart, plus buttons for charts it can draw.
- Year-by-year charts are labelled estimates (scans store invested, value and years held, not year-end values).

Screenshots: mock AI model; the demo portfolio's funds are fictional. `general-amfi-down` is the real
container state (AMFI blocked). `general-nifty-test-data` uses synthetic NAVs from tests/mock_mfapi.py,
not real market data.
