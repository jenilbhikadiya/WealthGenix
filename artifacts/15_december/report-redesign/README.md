# Scan report redesign (15 December)

Before (`before-*`) and after (`after-*`) screenshots of the web app, light and dark. Web only.

- **Layout** (`*-report-*`): cards in the same row now share one height, the "What this means" note sits at the bottom of each card, and a card left without a partner (e.g. Tax scan) spans the full row. Why this score, the new market chart and Holdings vs benchmark are full width.
- **Calmer charts**: one palette built on the mint/deep-blue theme (teal, deep blue, amber, sky), checked for colour-blind separation in light and dark. "Why this score?" now shows points *kept* per check (a full bar means nothing to fix) with a plain status word. Allocation is two simple 100% bars (you now vs suggested). The red-to-green goal bar, green-to-orange avatars and other mixed gradients are now flat theme colours.
- **Your portfolio vs the market** (`after-growth-chart-*`): growth line chart against Nifty 50, Midcap 150, Smallcap 250, Next 50 and Nifty 500 with 1M/6M/1Y/3Y/5Y tabs, index toggles, hover tooltip and period-return tiles. Index lines come from the AMFI NAVs of index funds that track each index. These screenshots were taken without internet access, so they show the clearly labelled **Illustrative** (simulated) lines; with live data the label goes away.
- **Chat spacing** (`*-chat-*`, `*-partner-copilot-*`): bubbles no longer stretch to fill the panel; tighter padding.
- **Partner Copilot**: no more "run a free scan" (an investor reply) for partners; "show ... as a chart" answers with charts from NJ data (`after-partner-copilot-chart-*`).
