# Language menu fix (16 Dec)

Bug: the header Settings > Language menu rows (English / हिन्दी / ગુજરાતી) and the note spilled outside the
menu card, so the selected English row looked different and page content showed beside it.
Cause: `.nav-right` is `white-space: nowrap`, the menu inherited it, the note did not wrap and
stretched the grid column past the 250px card.

Fix: menu resets `white-space`, rows stay inside the card, the selected row gets a flat mint tint
plus a check mark (no double outline), aria-pressed set. Same fix covers the account menu.
"View as" and "Logged in" are native selects and were not affected.

before-* / after-*: light, dark (Hindi selected), mobile 390px.
