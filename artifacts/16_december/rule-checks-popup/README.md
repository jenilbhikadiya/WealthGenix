# Rule checks in a popup (16 December)

jenil: the inline "Rule checks" list gets very long, show it in a popup.

- The report now shows a compact card: counts by impact, the top 3 flagged rules, and one "See all N findings" button.
- The popup lists every rule that fired: impact tabs, search, sticky group headers, scrolls inside, closes on ×, Esc or backdrop. On phones it is a bottom sheet.
- Fixed the big empty gap inside each rule card (a site-wide `.why` section rule added 70px of padding).

`before-*` = old inline list (note the gaps), `after-*` = summary card and popup (light, dark, Hindi, Gujarati, phone, search, tab filter).
Rule texts themselves are still English in Hindi/Gujarati, as before.
Code: PR #42 to main (merged), mirrored to main-2.
