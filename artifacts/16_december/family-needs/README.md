# Family needs (replaces the what-if simulator), 16 December

jenil shared a "Family Needs" user guide as the reference and asked to replace the
report's what-if simulator with something like it. Web only.

What the report now has, under the charts:

- **Summary banner**: mapped investments, unmapped investments, and the additional
  investment required as a monthly SIP **or** a one-time lump sum.
- **A card per need** (retirement, wealth creation, home, child's education, marriage,
  car, other, emergency fund, life cover): key inputs, current value vs target with
  the target date, a progress bar (funded today and projected), projected value, a
  status (on track, investment required, needs improvement, matured, cover gap) and
  expandable monthly cashflows.
- **Create / edit a need** with pre-filled inflation and return, an optional own
  target, a live estimated target, Reset and Delete, and a success step that leads to
  mapping.
- **Map investments**: pick a need (and an investor when the scan has several), map a
  % of each holding and a monthly SIP, with total / mapped / unmapped totals. A
  holding can't be mapped past 100% across needs.
- The scan's own goal becomes the first need, with everything mapped to it.
- Important notes and disclosures (methodology and disclaimer); the advisor block
  after it is the only call to action.

All numbers come from `XRayEngine.needPlan` / `needsSummary` in `web/js/engine.js`
(test: `node web/tests/needs.test.cjs`). Needs are saved per portfolio in the browser.

Screenshots: `before-*` = old what-if simulator, `after-*` = family needs
(light, dark, Hindi, Gujarati, mobile, create form, created, map investments, four needs).
