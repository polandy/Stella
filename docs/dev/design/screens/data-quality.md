## 5.5.8 Data quality

### Intent

The household-wide checks, gathered under Settings → *Data quality*: relationships Stella can
work out but nobody entered, people without a last name, people known by a first name only,
people at the same address who are not one home yet, and — with a linked Nextcloud book — the
facts a card and Stella disagree on. A
reader comes here to work a list down, a few answers at a time, without losing their place.

### Rules

#### The Data quality page

- Each check is a card like the rest of Settings: *Check relationships* (docs/dev/02 §2.4.1),
  *Last names* (§2.2.4; the `rename` icon, its line saying how many have none and how many have
  a suggestion), *People known by a first name only* (§2.2.3; the `tidy` icon, with a count
  pill while anyone is left) and *Same address* (§2.2, *A shared home*; the `home` icon, no
  count, since nothing is checked until asked), and, only with a linked Nextcloud book,
  *Nextcloud differences* (§2.16.3; the `sync` icon, with a count pill while any wait).
- The checks live here, not in the People directory (§5.5.3).
- *Last names* (docs/dev/02 §2.2.4.2): every row, in every section, has a ⋯ menu holding the
  lower-ranked names, *Not …* for each proposed name and, under a divider, **No last name** with
  a one-line hint (*They have none, and that's fine. Stella stops asking.*). In *No suggestion*
  the menu sits beside the name on a phone, where the field wraps below, and after *Save* on a
  wide screen.
- Both answers save at once and say so in an undoable toast; the person moves (to the next
  name, to *No suggestion*, or off the list) when the list reloads.
- Two `<details>` drawers close the page: *Names you said no to* with *Offer again*, then
  *Without a last name* with a one-line intro and *Ask again* per person, its accessible name
  carrying the person's name. The empty state reads *Everyone has a last name or is fine
  without*.
- The first-name list gives each row a one-line description field and a small *Save* under the
  name; a saved row leaves the list.
- Its names link to the profile; the list offers neither merging nor archiving itself.

#### Check relationships

- Closed, the screen is an `EmptyState` with one primary action; no rule runs until it is asked
  for.
- Asked, it is a count, *Check again*, and one card per person: the avatar, the name linking to
  the profile, and that person's claims as the **same rows the person page uses**
  (`KinSuggestions`).
- **Nothing is dropped, everything is folded**, at three levels: **ten people to a page** with
  a pager; **five claims per person**, the remainder named (*1 more for Selina Gerber*, never a
  bare *more*) with a link to that person's own review panel; and the declined log moving from a
  `<details>` drawer to **its own address** once it passes ten.
- **The header counts the household, the range counts the page**: *6 open across 1 person*
  beside *People 1–10 of 96*. A search narrows the range and never the header.
- Every control — pager, search and log included — is a form or a link, so the screen works
  with JavaScript off; an answer returns to the page and search it was given on.
- **A row says what its claim follows from**, in one sentence under the claim. Every name in
  both is underlined, in `fg-subtle` (not `border`), and leads to that person. Names are not in
  the link colour.

#### Same address

- Closed, like *Check relationships*: an `EmptyState` (*Nothing checked yet*) with *Check
  addresses*, which opens `?check`; nothing is read before.
- Asked, it is *N open* and one card per finding: the `home` icon and the line in bold; when a
  home already has it, *Home of Anna and Peter* and a one-line hint that the others move in;
  then each person with the line — avatar, name linking to the profile, and their own spelling
  under the name in small type (beside it, a phone cut the name short); then *Not the same* (ghost) and *Make one home* / *Join the home*
  (primary, `home` icon), right-aligned and wrapping on a phone.
- Both answers leave at once and are held in the toast for the undo window (`heldAnswer`, as
  below); once sent, the page reloads its data.
- The empty state reads *All checked*; a `<details>` drawer *Not the same (n)* closes the page,
  each row the line, the names under it and *Ask again*.
- Offline, a line says answers wait for a connection and the buttons are disabled; when a login proxy wants a
  new sign-in, it says answers wait for that.

#### Nextcloud differences

- A line says that Stella keeps its side and leaves the card alone until answered.
- One card per difference: the avatar, the name linking to the profile, and the fact under it
  with a small `--warning` icon (*First name*, *Last name*, *Birthday*, *Photo differs*).
- Below, the two sides as two buttons side by side — *Keep Stella's* and *Take the card's*, each
  showing its value (a date in the reader's language; for a photo, both pictures, or *no
  photo*). One tap answers; the row leaves when the list reloads.
- *Take the card's* on a picture Stella cannot keep (not a JPEG or PNG, or over 400 kB) answers
  nothing: the page's error line says why above the list, and the row stays.
- The empty state reads *Nothing to answer*. Without a linked book the page does not exist.

#### Answering a row (here and on a person's page)

- **An answered row goes at once**: it fades as it closes, over 200ms, and while it closes the
  list gives the height it loses back to its own scroll offset, so whatever stood below the row
  stands in the same place when it is gone (0px of movement). At the top of a list there is
  nothing to give back, and the rows below do move.
- *Undo* lives in the toast for eight seconds.
- Under `prefers-reduced-motion` the row simply goes (docs/dev/04 ADR-012).
- **A keyboard answer keeps its place**: once the row has gone, focus moves to the **same
  button of the row that took its place**, so a run of *Decline, Enter* goes on down the list.
- Rows are read in page order across the whole screen: a person's last answer carries on into
  the next person's first row; with nothing left below, the nearest row above; with no row left
  at all, the screen's heading (*Check relationships*, or *Suggestions* / *Also true?* on a
  profile), which is focusable for exactly this. Never the person's own name.
- Only a keyboard answer (`:focus-visible`) moves focus — a click never does — and never when
  the reader has already put focus somewhere else or the row left for another reason (an undo,
  a refresh).
- Focus moves the same under `prefers-reduced-motion`. The decision is
  `src/lib/relationships/answer-focus.ts`.

### Why

Checks live in Settings so the People directory stays a place to find people rather than a
to-do list. *No last name* exists so the *Last names* list can empty: some people simply have
none the household will ever know, and a list that never empties stops being read. Its drawer
sits on the same page, beside the declined names, because that is where a member looks for
someone who has gone from the list. Merging and archiving stay on the profile, where they live in the ⋯ menu.

*Same address* is a card per line, not per person, because the answer is about a line: one
tap moves everyone shown. Each person's own spelling stays visible so the reader can see why
they match before saying yes. It runs on request like the relationship check, because it reads
every address the viewer may see.

*Nextcloud differences* puts each side on its button because the answer *is* the value: reading
and choosing are one look and one tap, and there is no separate confirm to miss.

The rule engine runs only when asked because it computes the whole household (docs/dev/04 §4.9),
and nothing it finds is dropped (docs/dev/04 ADR-010) — so the screen folds instead. The header and
the range answer two different questions: how much work is left, and where in it the reader is.
Using the person page's rows means an answer means one thing wherever it is given.

The *follows from* sentence was measured: it costs the row nothing at the review's own width
(66px, unchanged) and one line on a phone. The underline is `fg-subtle` because, measured on the
dark theme, a border-coloured rule vanished against the row and the names read as plain text in
one theme and as links in the other. Names stay out of the link colour because the two buttons
beside them are the call to action, and a row carries up to six names.

An answered row hands its height back so the next row is never pulled up under a finger; a plain
collapse moved everything below by a full row (74px). That it fails at the top of a list is the
honest limit. Focus skips the person's own name because their card leaves the page once its
answers are sent and would drop focus a second time. A click never moves focus so the pointer's
0px hold is untouched, and focusing a button says nothing new, so the toast's announcement is not
talked over.
