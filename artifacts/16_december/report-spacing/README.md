# Report spacing: switch idea cards (16 Dec 2026)

PR #44 (main), mirrored to main-2.

- The landing `.why { padding-top: 70px }` leaked into the switch card's reason line, leaving a big gap. Now scoped to `#why`.
- Fund-type tag and uplift pill sit side by side; both funds top-aligned; readable width when one card fills the row.
- Per-card "Contact an NJ advisor for free" removed: the advisor block under the cards is the one CTA. Advisor name on its own line.

`before-*` = old main, `after-*` = fixed. General and E-Wealth, light/dark, en/hi/gu, desktop (1440) and phone (390), plus the one-card case from the bug report.
