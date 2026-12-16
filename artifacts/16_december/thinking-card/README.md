# Thinking card always visible (16 December, PR #50)

jenil: after tapping the robot and asking something, the "thinking" card was cut to a thin sliver above the suggestion chips.

Fix (web only, merged to main in PR #50):
- Chat log rows are sized to their content and the card can't be squeezed.
- The card stays scrolled into view while it grows; in a short window its top stays visible.
- Suggestion chips fold away while an answer is coming, then come back.
- Partner Copilot's thinking card gets the same keep-in-view behaviour.

Shots: General, E-Wealth and Partner Copilot, light and dark, desktop (1440x900) and phone (390x844), taken with a slow mock model after several long answers. `*-report-short-window` is the scanned report in an 800x500 window: before, the chips left room for only part of the card; after, the chips fold and the whole card shows. Partner "before" shots predate the Partner robot (PR #48), when the copilot showed only "Looking it up…".
