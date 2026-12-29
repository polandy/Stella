## 5.5.21 Gift stock

### Intent

A member who bought presents ahead — in the shop, or in front of the cupboard — notes them in a
few taps, and later sees what is still free and where it is kept (docs/dev/02 §2.25.17).
Mockups: `docs/dev/mockups/gift-stock/stock-list.html`, `stock-add.html`, `stock-assign.html`,
`stock-scan.html`, `stock-suggest-item.html`, `person-from-stock.html`.

### Rules

- **`/gifts/stock`** heads with *Gift stock* and *4 with something free* beside it, one line on
  what the page is, and on a desktop the primary *Add to stock* at the heading's right.
- Under the intro the gift list's pill `Tabs` (`GiftListTabs`): *By person · By occasion ·
  Stock*, the last with the number of items with something free. Here every tab is a link
  (`Tabs` `href`): the views open `/gifts?view=…`, which also keeps the choice
  (`listViewPreference`); on `/gifts` the views stay buttons and *Stock* links here.
- With items saved by their code alone, a `bg-warning-soft` box under the tabs: *2 without a name*,
  *Scanned without a connection, or not found.* and the secondary *Look up names* (disabled while it
  asks; absent with lookup off). Its answer is a toast. Such a card wears the *Name missing* chip
  (`bg-warning-soft`) after its title.
- With two places or more, a chip row *All places · Attic · Office cupboard* (`aria-pressed`)
  filters the cards; with one place or none it is not shown.
- One card per item (`bg-card`, `shadow-card`), newest first: the item's picture or the box icon tile
  (both 56 px; a tap on a picture shows it at up to 320 px), the title and
  the *Private* mark on one's own private item, the free count as a chip (`bg-success-soft`
  while something is free, `bg-bg-sunken` at none) and *3 bought*, then the place, the ages
  (*6+*, *3–5*, *up to 12*), the value, one day (*bought 2 December 2026 at the toy shop*, else
  *added on …*, a shop then standing by itself), the note and the link. No description: the list
  stays calm.
  Then one line per piece handed out (`stock-piece`): the avatar (22 px), the name linking to the
  person's Gifts card, and at the right in `text-xs` `--fg-subtle` what it is for (the when
  chip's words) or *given 14 Feb 2027*. At the foot the primary *Assign…* (gift icon) on the
  left while something is free; the pencil opens the form on the item, the cross removes it with
  *Undo* (`RemoveButton`).
- Used-up items fold under *Given away · n* (a `details`), dimmed.
- Items kept on the device without a connection stand above the cards as *waiting* rows
  (`KeptItem`), as on other lists; the outbox panel lists them too (*· into the gift stock*).
- **The form** is one `dialog` (`StockSheet`) — a bottom sheet on a phone, centred on a desktop:
  the secondary *Scan a code* (barcode icon, full width, only where a camera can be asked for),
  *Code (EAN), if you want to type it* with its 52 px line (`bg-bg-sunken` for found and already in
  the stock, `bg-danger-soft` for a wrong code, `bg-warning-soft` for no connection or lookup off;
  docs/dev/02 §2.25.17), *What?*, the picture row (72 px high in every state: slot, one line, *Photo* on touch devices and
  *Choose a picture*; the slot with a picture is its remove button), a stepper *How many?* (−, the number, +; 1–99), *Where is it kept?* as chips of the
  places in use plus *Somewhere else…* for a new one, *Description* (a field 101 px high in every
  state, not resizable, scrolling inside; under it a 48 px row with *181 of 600 characters* or,
  while empty, *Helps when searching.*, and *Empty it* or *Use the suggestion*, 10.5rem wide, disabled
  with nothing to do; *from the lookup*, *from the assistant* or *suggestion emptied* at the right of
  its label), only with an assistant a second 48 px row in every state (the note, two lines at most,
  `role="status"`, and one button 10.5rem wide: *Use our form* with `sparkle`, *Cancel*, or *Back to
  original* with `restore`; a spinner while working, a check once rewritten, the crossed-out cloud in
  `--danger` on a failure, both icons left out below 380 px so the note fits), then
  *More* unfolding *Bought on* (today on
  a new item), *Bought at*, *Value* per piece, the ages, *Note* and *Link*. At the foot the
  author's *Only you see it* box, or *Shared with the household* for anyone else; *Add 3 to
  stock* (the count in the button), *Count one more* or *Save*. The changing form ends, under the fold, with *Added
  on {day}* in small muted text. A refusal stands in the form with its reason.
- **Scan a code** is a `dialog` of its own over the form (`ScanSheet`): a bottom sheet 720 px high on a
  phone, 700 px and centred on wider screens, at most 88 % of the window. Two boxes keep their height in
  every state: the camera (200 px, `bg-scrim`, a frame and *Hold the barcode inside the frame*) and under
  it the result (252 px: a spinner with *Looking for a barcode …*, *No picture is saved or sent.* and at
  its foot *Type the code*). Without a camera the first box says why with the crossed-out camera on
  `bg-bg-sunken`, and the second holds *Code (EAN)* with the primary *Look up* where *Type the code* was.
  *Read from a picture* stands in the footer in both; *No barcode found in this picture.* in the result box.
- **The scan card** (`ScanCard`, on a new item only) takes the result box, 252 px in every state, with the
  primary *… · keep scanning* button at its foot so it never moves. On top a 56 px slot (the suggestion
  with ✕, ↺ once dropped, the stored picture, or the box icon) beside the name and at most two lines; then
  the stepper, and the place chips in one row that scrolls sideways (beside the stepper where nothing is
  known or there is no connection; none for a box already in the stock). Under the box, one line: *Just added
  · n · last: …* or the refusal. The footer has *Done* at the right; *Read from a picture* is disabled
  while a card is open.
  With *Only you see it* ticked there is no card: one code goes into the form.
- **Assign** is a second `dialog` (`StockAssignSheet`), sheet on a phone, centred on a desktop:
  *Assign “Lego fire station”* with *1 of 3 free · Attic* under it; *For whom?* — the multiple
  `PersonSearchSelect` (chips), at most as many as are free; anyone holding an open piece is
  left out of the search and named below it (*Already has one: Ben*). *For which occasion?* —
  three chips: *Birthday* (with one person picked, their day: *Birthday · 14 Feb 2027*),
  *Christmas 2026*, *Now*; with someone picked who has no birthday on record a
  `bg-warning-soft` line names them and *Assign* stays disabled. *Who gives?* is
  `GiftGiversField` folded to *From us* until opened. The foot says *1 free afterwards* /
  *none free afterwards*, *Cancel*, and the primary *Assign* (*Assign 2* for several). A
  refusal stands in the sheet; on success the toast says *Assigned: …*.
- **Coming up** on the assign sheet (from the stock only, not from a person): a small *Coming up in
  the next 90 days* label and a bordered list under the search, per person the avatar, the name, the
  cake icon for a birthday, *Birthday · 14 Feb 2027 · turns 8*, and the tick box at the right end
  (checked row `bg-primary-soft`; unticked ones disabled once every free piece is taken). Ticking
  keeps the tapped row where it is when the chips above wrap.
- **Who could this suit?** (`stock-item-suggest`, ghost with `sparkle`) stands beside *Assign…* on a card
  with something free, only with an assistant; a card narrower than 24rem gives it a row of its own, so
  *Needs a connection* never moves a neighbour. Its sheet (`StockSuggestSheet`) is a bottom sheet 720 px
  high on a phone, 700 px and centred on wider screens, at most 88 % of the window, the middle scrolling:
  title, present, free count and ages; *Coming up in the next 90 days* as a bordered list (28 px avatar,
  name, *Birthday · 14 Feb 2027 · turns 8*, *Assign…*) or one line that nobody has an occasion; then the
  assistant's block; at the foot *Suggestions only. Nothing is saved until you assign.*
- **The assistant's block** (`StockSuggestions`, docs/dev/02 §2.28.18) is the same in the sheet and in the
  picker: `bg-card` with a `--primary` border at 30 %, headed *Ask the assistant*, then *The assistant
  suggests*, in `--primary` with `sparkle`. Asking, waiting and failing share one row at least 64 px high,
  the text at the left and one button at the right (*Ask the assistant*, *Cancel*, *Try again*, *Needs a
  connection*), so neither the seconds nor a failure moves the page. A suggestion shows the 32 px avatar or
  the 36 px picture, the name, on a person the occasion under it, the reason and *Assign…*. In the picker a line under
  the row says what is read.
- **The quiet line** under the ideas of the Gifts card, `text-sm --fg-muted` with the box icon:
  *4 presents in the stock · Pick one for the birthday*, the second half a text button in
  `--primary`.
- **The picker** (`StockPickPanel`) opens in the card under the ideas, a `bg-bg` panel headed *From
  the stock for the birthday · 12 Jan* with a close button: *Free, and the age fits* and *Also free*,
  each a list of rows (36 px picture or box icon, title, *4 free · 3–6 · Office cupboard*, *Assign…*);
  a row outside its ages is muted and says *outside the ages*. *From the stock…* in the ⋯ menu opens
  it on an empty card too and brings it into view. It closes on the cross and after an assignment.
- On a phone a FAB *+ Stock* sits above the bottom bar (`md:hidden`); `/gifts/stock?add` (the
  palette's *Add to stock*) opens the form at once. Toasts stand above the FAB, never over it.
- Empty: `EmptyState` with the box icon, *Nothing in the stock yet.*, the hint and *Add to
  stock*.

- A gift taken from the stock wears the item's picture (44 px) after its state mark on the person's
  Gifts card; a gift without one is unchanged.

### Why

Assigning reuses the bought gift whole, so the sheet asks only what a gift from the cupboard
lacks: whom, when, and who gives. Occasions are chips, not a when picker, because presents from
the stock go to birthdays and Christmas; anything finer is the gift's own *Assign…* later.

On a person the picker stays in the card, beside the ideas it competes with, and the line is one
sentence: a present in the cupboard is an offer, not a reminder.

The stock is visited a few times a year, so it stays out of the navigation and joins the gift
list as a tab, where a member already thinks about presents. Adding is built for one thumb in a
shop: only the title is needed, the count is a stepper, places are chips, and the rest folds
away. The free count is the one number the page is for, so it is the coloured chip.

Several boxes after a shopping trip are one tap each: the sheet stays open and the card answers where
the camera already is, so the eyes need not move. A wrong name is rare and is changed in the item's
form; a field on every card would slow all the others.

The shortlist stands above the assistant's suggestions and never waits for them: a local model takes
seconds, and the member who already knows whom to give it to should not.
