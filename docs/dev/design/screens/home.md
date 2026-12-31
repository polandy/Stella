## 5.5.1 Home

### Intent

Where a member lands. They come to write down what just happened, to read what the
household has written lately, to see whose date comes up next, and what is still to do.

### Rules

- The capture field sits over the household stream (docs/dev/02 §2.22). On a phone the
  *What happened?* heading is left to screen readers, Home starts with the date line and *This
  week*, and the composer is a **sheet** opened from the tab-bar pencil. A save closes it with
  *Moment saved · Undo · Show* (eight seconds, docs/dev/02 §2.23); *Show* scrolls to the moment's row, which flashes once —
  the sheet hid where the moment landed, so the toast points there (docs/dev/02 §2.22.1).
- Under the capture field's card, one muted line *Or use a form:* with the chips *Gift idea*
  (`gift`), *To-do* (`todo`) and *New person* (`addPerson`). A form takes the card's place; its choices are radios drawn as
  chips that wrap, every control 44 px on touch (docs/dev/02 §2.22.1).
- The field grows with its text, with no scroll of its own. *Focus* (ghost, small, its icon
  alone at 16 px) stands above it at the right and lets the composer fill the window (*Composer in
  Focus*, docs/dev/05 §5.7). The icon, not the button's padding, ends where the field ends; a finger
  hits the whole 44 px square around it (§5.9).
- Home has no search field of its own: a phone's *Search* tab opens the one finder
  (docs/dev/05 §5.4).
- While *Save* is off and something is typed or a photo added, the composer's status line says
  why, in `--fg-muted` rather than the line's usual `--fg-subtle` (docs/dev/02 §2.22.1). A missing
  person alone never turns *Save* off: pressing it asks *Who is it about?*, so no member takes it
  for broken, and the line says nothing for it.
- The line of people stands above the field as soon as the field has text or takes the focus, or
  somebody is chosen: *About*, the chips, the names found in the text as dashed
  *＋ name* chips, then the dashed *＋ Person*, with *nobody yet* while there is neither a person
  nor a suggestion (docs/dev/02 §2.22.1). The home offer follows once a person is there, as on
  the person page (§2.20.3). A click or a *Tab* out of the empty composer puts the line away; a
  mere blur does not, since some browsers give a tapped button no focus. The bar's buttons never
  bring it. The line shares its row with *Focus*, so nothing moves as it comes and goes. Many people
  wrap left of the icon, which stays on the first line; the home offer and the person search take the
  full width below. The Tab key takes them before *Focus*, so the line and what it opened stay together.
- With the assistant on (docs/dev/02 §2.28), the bar's one primary is **Continue** with the
  `sparkle` icon and a ghost **Save as a moment** stands left of it; once the preview is shown the
  primary is *Save N items* again and the ghost button is gone. Offline Continue is off and reads
  *Needs a connection*. ⌘/Ctrl+Enter does what the primary says.
- The preview (`ChangeList`) lies under the field in a `--bg` box headed *What Stella would
  change*. One card per row (`ChangeRow`): the kind with its icon, the person, the fields as a
  label column and a value column, then the side effects in `text-xs` `--fg-muted`. The box sits at
  the card's top right (§5.1); a row left out has a dashed border. Removing rows follow in a group
  of their own with a `--danger` heading.
- A replaced value stands struck through in `--fg-muted` before an arrow and the new one. A value is
  a `--link`-less underlined button that opens its editor in place (`ChangeField`): a text field, a
  date field, or choice chips, with *Keep* beside a field. An emptied value reads *Fill this in* in
  `--danger`.
- A settled person is the card's header: avatar, name in bold, under it the line that tells them
  apart and, for a corrected spelling, *You wrote "…"*; tapping it asks *Who is meant?*
  (`PersonPick`): the candidates with their lines, then *Find someone else*. An open person is a
  dashed `--warning` chip *? Anna*. A gift's giver is the same control as the value of *From*, with
  *None of these* in its question (§2.28.3).
- A new person is a row of its own before the others, with the `addPerson` icon, *First name* and
  *Last name* as fields, and *Nobody in Stella has this or a similar name.* under them. An open
  name's question ends with *Add as a new person*, a `--link` line with the same icon. Rows that
  wait for a left-out new person are disabled and read *Add the new person first.*
- A change to a record (docs/dev/02 §2.28.13) is a row like the others, its title *before → removed* for a removal,
  which sits under *Removing* with no tick. Where nothing fits, the row has no fields and no box: one `text-sm`
  `--fg-muted` sentence, *Stella finds no gift idea “Teleskop” for Oskar*, and for a gift bought and a to-do
  ticked off a `Keep`-sized secondary button, *Add it instead*. Where several fit, `RecordPick` lists them as
  full-width buttons, the title over a `text-xs` line with its stage and the day it was noted; the picked one is
  `--primary-soft`. A note of somebody else adds *Written by* and no box.
- A delete or a merge of a person (docs/dev/02 §2.28.15) sits under *Removing* too. A delete offers *Archive
  instead*, a merge *Swap*, and a merge that would show a private person asks in the row with a tick box of
  its own; the row's box stays off until that is ticked. While such a row is ticked the save button is
  bordered with a `--danger` label and names act and person, wrapping on a phone.
- A value always reads in full: it wraps, and its editor grows with the text. It takes no line
  break; Enter closes the editor and Escape restores, neither submits the composer.
- Under the rows, each change Stella cannot make yet is one `text-sm` `--fg-muted` line, *Not
  possible here yet: change the name of Lea Muster* (docs/dev/02 §2.28.2): no box, no tick, nothing
  to save. What it asks for is a `--link` link to the person's page, plain text while Stella does not
  know who is meant; a long line wraps. *There is nothing to change here* shows only when there is
  neither a row nor such a line. The link stays in the tab, so *Back* brings the text and the rows
  back as they were (docs/dev/02 §2.22.1).
- The primary counts the rows (*Save 3 items*, *Nothing ticked*), and the bar says how many
  questions are open. On a phone the rows are the sheet's second step, with *‹ Text* back and
  *Suggestions (N)* forward, so the sheet never holds a field and a list at once.
- A sheet taller than the screen scrolls as a whole; its bar sticks to the foot of the screen and
  *‹ Text* to the top, as the bar does on the page under a long text. On a screen under 36rem high
  (a phone on its side) they scroll along, as a bar that stayed would leave the rest no room.
- Under the field, a ticked set over 30 rows says so in the bar in `text-xs` `--danger`. A row
  changed meanwhile or refused is followed by one `--warning-soft` line. Photos that wait for the
  moment row to be ticked are said in the bar in muted `text-xs`, with a small ghost *Remove photos*
  beside it (docs/dev/02 §2.28.2).
- After Save the preview gives way to the saved list (`ChangeResult`), the same `--bg` box: the
  count as its heading, one line per row with the `done` icon, then *Undo everything* (secondary)
  and *Write something else* (ghost). Undone, it says so and offers *Edit the suggestion*. A moment still in the
  journal is said in a `text-sm` line with a `--link` to that journal. On a
  phone the sheet stays open with it.
- While the assistant waits, *Continue* keeps full strength with the `Spinner`
  (`aria-busy`, `aria-disabled`; a tap sends nothing), and one status line
  (`ComposerSortStatus`, `role="status"`) lies on top in the bar under the field in a `--primary-soft` tint for the
  reading and for *Ask*: spinner, *Stella is reading your text.* (*looking it up* for *Ask*), and
  from 5 s on *This is taking longer than usual. Stella gives up after N seconds.* in a muted
  second line, a small ghost *Cancel*. It never covers the field, so the text stays readable
  and editable. A failure is a `FormError` banner, *Your text is still here. Nothing was saved.*,
  and *Save as a moment* (ghost) and *Try again* (secondary) under it.
- With the assistant on there are no tabs: the one field takes writing, changing and asking, and
  `MomentComposer` routes the text (docs/dev/02 §2.28.1, `src/lib/assistant/route.ts`). A question's
  answer (`AskAnswer`) opens under the field in a `--bg` box — serif text, source chips with the
  kind's icon, a muted *Looked up* line, a ghost *Save as a moment* — inside an `aria-live`
  region, so a screen reader hears it arrive. The preview carries a link-styled *Answer it as a
  question*. `/?compose&ask=…` (the palette's *Ask Stella*) puts the question in the field and asks
  once, without the reading (docs/dev/02 §2.28.8). The field keeps its text through every switch.
- The stream is narrowed through **one Filter button** at every width: there are no chip rows
  on the page. It opens a dialog holding three groups of chip links with `aria-current`, *What*,
  *Who* and *Tags*, in the Circles chip style, wrapping and never scrolling sideways.
- The third group, *Tags*, follows while the household has a tag: *All*, the **eight** most used
  tags as `TagChip`s in their own colours with their counts, and an *All tags* link to `/tags`.
  Tag chips toggle, so several can be chosen; the stream then holds the moments carrying them
  all. A tag chosen from beyond the eight joins the group so it always shows what is chosen
  (`homeTagChips`, `src/lib/hashtags/tag-pages.ts`). Narrowed by tags, a line over the stream
  says *5 moments with #crafts · Show all* (*2 moments with #crafts + #kids*); the pill counts
  each chosen tag and its summary names them as *#crafts · #kids*.
- The button, chips and dialog are one component, `StreamFilter`; a moment's row is `StreamMoment`,
  shared with a tag's page (§5.5.11).
- The button is the **Filter pill**: the filter icon, *Filter*, the number of narrowed groups
  in a `--primary` badge, the pill tinted `--primary-soft` while narrowed. What it says is the
  pure `filterPill` (`src/lib/stream/filter-pill.ts`). Below `md` the narrowed-to names stand
  beside it as one short line of text. From `md` the pill sits at the right end of its own line
  over the stream, the active choices left of it as chips, each a link with a cross, named *Remove the filter …*, that takes
  that one choice off (`withoutNarrowed`); taking off the kind takes the tags with it. From
  `md` pill and chips are at least 32 px high with a mouse and 44 px on touch.
- The dialog holds *Show everything* while narrowed, and *Done*. It is one native `popover`:
  below `md` a **bottom sheet**, from `md` a centred box at most 32rem wide, rounded on all
  corners. Escape, a click on the backdrop and *Done* close it and focus returns to the pill;
  Tab cycles inside it. Its chips work with JavaScript off. From `md` a choice closes it; on a
  phone it stays open over the narrowed stream, so several can be picked.
- **Coming up** (docs/dev/02 §2.13.3) is one band; each row is an avatar, the person, one line of
  context and one action, *Write a moment*. A person with open gift ideas gets one more line
  beneath: the gift icon and *2 ideas* in `--link`, `text-xs`, to their Gifts card; its
  accessible name says *2 gift ideas for Hilde*. Its own line, not on the *Write a moment*
  line, because the 17 rem rail would wrap them mid-phrase. A person with bought gifts of the
  household's own still to hand over gets *Ready: Scarf, Teapot* the same way, with the bag icon
  — a gift somebody else gives is *Done* and adds nothing (docs/dev/02 §2.25.9).
  An outing booked with them reads *booked: Zoo* and the undated ideas *1 idea together*, with
  the outing icon, to their Outings card (docs/dev/02 §2.27.7).
- **Outing ideas in *Coming up*** (`ComingUpPlan`): the next three dated ones are rows of their
  own, sorted in among the dates — the person's avatar, the idea's title, then *Outing with
  Mia · on Saturday* in `text-xs`. A passed one stands first and asks *Done? Still on?* in a
  `--warning-soft` group: *Done*, *Next year*, *Keep without a date* and *Delete*, all `sm`;
  on a phone it is never behind *Show all*, which counts the other rows.
- **To-dos** (docs/dev/02 §2.26.6, `TodoBand`): the to-do icon and *To-dos*, then up to three
  rows of what is overdue or due within the week. Each row (`HouseholdTodoRow`,
  `variant="band"`) is a 28 px avatar, the line as the checkbox's `<label>`, and under it in
  `text-xs` the person as a link to their To-dos card · the day (`TodoDue`), the box at the
  right end (§5.1). *Show all N* beneath is a link to `/todos`, N every open to-do, shown only
  when `/todos` holds more than the band. Mockup:
  https://claude.ai/artifact/5Lj9VzJEqR7My3sEL2vhjq
- **The rail, top to bottom, at every width:** today's date in the reader's language (*Tuesday
  22 December*, `text-sm` muted, the household's day), the card **This week**, under it what
  *Everything ahead* opens, then *On this day*.
- **This week** (`ThisWeek`) is one list by urgency, ranked by `thisWeek`
  (`src/lib/calendar/this-week.ts`): **four rows below `lg`, six from `lg`** — the server sends
  six and CSS hides the last two below `lg`, so nothing moves as the page comes alive. It ranks
  every date and outing that is due, not only those *Coming up* lists. Due are to-dos
  overdue or within 7 days, dates within 14 days, outings within 7 days and a passed outing
  that asks. The head is *This week*, the number due in muted text (none when 0) and at the
  right the text button *Everything ahead* (`aria-expanded`).
  - A to-do row is `HouseholdTodoRow` (`variant="band"`), ticked in place with the toast and
    *Undo*; the ticked row leaves the card and *Undo* brings it back. A tick kept on the device,
    not sent yet, stays struck with its own *Undo* and is still counted.
  - A date row (`AheadDateRow`) is one link to the person, ≥ 44 px: the 28 px avatar, *name
    and occasion* in `text-sm font-medium`, under it in `text-xs` muted the distance · the
    gift line (*Ready: Scarf*, else *2 ideas, nothing bought*, else *Nothing yet*), at the
    right the chip *No gift* (danger when the day is today, warning within a week) and a
    chevron.
  - An outing row is `ComingUpPlan`; a passed one keeps its question and answers.
  - **Christmas** (`ChristmasRow`) stands from fourteen days before Christmas Eve to Christmas
    Eve itself, ranked and capped like any date: one link to `/gifts?view=occasion`, ≥ 44 px, a
    round 28 px badge with the gift icon in the tone's colour (gifts to buy: warning; all ready:
    success; no ideas: muted; never danger), *Christmas · in 2 days*, at the right a chip and a
    chevron. It counts everybody on the Christmas list (§2.25.18), a person with no idea too: such a
    person is still to buy. The second line is one of three: *No gift ideas
    yet* (nobody; no chip), *3 of 3 gifts ready* (chip *Ready*) and *2 of 3 gifts ready · 1 still
    to buy* (chip *1 to buy*). For one person the line says *1 of 1 gift ready*.
  - An overdue to-do and a date today without a bought gift say their first line in `--danger`.
  - More due than shown: a last row *Show all N* opens *Everything ahead*. Nothing due: one
    row with a tick, *Nothing is due this week*, and *Next: what, when* for the nearest item
    ahead. The card stands while there is an open to-do with a day or a dated
    outing, however far ahead, a date within the next 30 days, or the Christmas row; with only
    memories it is left out.
  - A refused tick or *Done* is said under the list while the fold, which says it too, is
    closed.
  - A private to-do or outing is listed like any other, for its own author only; the outing
    keeps its mark.
- **Everything ahead** is closed at first and not remembered; open, it shows the full *To-dos*
  and *Coming up* sections below the card, each with its heading and never folded to a line.
  While the Christmas row stands, it is repeated above *Coming up*, so a capped card still
  leads to it and the fold is never empty. From `lg` it stands on the page itself, so there its
  hover is `--card`, as on the *Coming up* rows.
  It opens and closes without motion. With nothing but later to-dos it holds the to-do band's
  *Show all N* alone.
- **On this day** (docs/dev/02 §2.12.1) is the **last** band of the rail (`MemoryBand`): the
  history icon and *On this day*, then one row of up to four square thumbnails (`MemoryPhotos`,
  `grid-cols-4`, the year in `text-[10px]` on each) — the gallery's first, then Immich's with the
  *Immich* pill top right, each a button opening the Immich lightbox (the day and time taken,
  *1 of 7*, back/on wrapping, *Open in Immich*). While Immich answers, a band that stands anyway
  fills the row with grey `--bg-sunken` tiles (pulsing unless reduced motion); a band with
  nothing else stays absent until Immich has photos. Then the entries under `text-[11px]`
  uppercase `--fg-subtle` labels *1 year ago · 2025*. A row (`MemoryRow`) is one link: up to two
  overlapping 28 px faces, the first line in `--fg`, truncated, and under it in `text-xs`
  `--fg-subtle` the names · the kind, plus the private mark. A private line is veiled, passive
  inside the link. *More from 1 November* in `--link` beneath, only when `/on-this-day` holds
  more, Immich's photos counted. It never moves the rail above the stream. Mockups:
  https://claude.ai/artifact/DH3TemNZHmgoy6iBVfR17p, Immich: https://claude.ai/artifact/8VokZyK43zm7RYLXJHYrHU
- From `lg` the bands stand in a **rail** on the right, a 17 rem column. Below `lg` it is the
  same vertical list at full width; nothing on the page scrolls sideways.
- *This week* is a card of its own (`--bg-card`, bordered below `lg`). Below `lg` the open
  sections and *On this day* share a second card (divided rows).
- Below `lg` **On this day folds to one line** (`RailSection`): its icon in `--primary`, the
  title, then in `--fg-muted`, truncated, *how many · the first* — *5 · Rosa's first steps,
  2024* (`railSummary`, `src/lib/stream/rail-summary.ts`) — and a chevron. A tap opens it in
  place, nothing remembered. A private entry is never the one named. The line is a ≥ 48 px
  button with `aria-expanded` inside the band's heading. From `lg` it always stands open.
  Mockup: https://claude.ai/artifact/9hayQj8bvDjxia6EPbZcsS
- *Coming up* stops after **three rows** below `lg`, *To-dos* after three at every width,
  each with *Show all N* beneath.
- Below `lg` the rail always stands **above** the stream.
- Each band is **absent when empty**, and the rail with all of them. From `lg`
  its column goes too and the stream takes the page's width.
- A moment's body keeps a 72ch measure (§5.3).
- **The stream's foot** (`StreamMore`) loads the next page of 40 once it comes within 600px of
  view, through an `IntersectionObserver`; *Show older*, a quiet link to the same address, is the
  keyboard and no-JavaScript path, and a polite live region says *Loading older entries…*.
  When nothing older is left, a line says *That is everything* — only after the first page, so
  a short stream ends quietly. The page count is `?pages=N` (`src/lib/stream/pages.ts`), replaced
  rather than pushed; a page snapshot puts `#content`'s scroll back on *Back*, which SvelteKit
  does only for the window. A load is a navigation, and the newest one wins: the foot does not
  load by itself while the reader is going somewhere, or while the shell holds their navigation back
  to send pending removals — it would take them back to Home.
  Its own load holds nothing back and sends nothing: a toast's *Undo* keeps its window (docs/dev/02 §2.23).
- Each stream row ends with the **time of day** it was written, in the viewer's locale
  (*08:41*), under *Today* and *Yesterday*; under an older day it ends with nothing. The full
  date and time are the time's tooltip. The grouping and that choice are the pure
  `streamDays` / `streamTime` (`src/lib/stream/days.ts`), handed the clock.
- **A run of record changes is one row** (docs/dev/02 §2.22.2): the *people* icon in a muted
  round badge where a face stands, the sentence with the count, the newest item's time, and under
  it the text button *Show them* / *Hide* (`aria-expanded`, a tap target). Unfolded, the single
  rows stand under the sentence, indented to its column, each drawn as it is on its own. No
  type badge on the run's row: the sentence names the kind.
- The stream keeps the order of **writing time**. A moment whose entry day is not the day it was written on names it before the time (*for Mon, 30 Nov*, `entryDayNote` in `src/lib/stream/days.ts`, both days in the household's zone), so a back-dated row does not look out of place.
- A moment's people are the mention chips in its body and nothing more. An interaction keeps
  its row of participant avatar chips beneath it.
- **A row's avatar is its subject, not its author**: the anchor of a moment — up to three
  overlapping faces (+N) when it is about several people, all named in the sentence (docs/dev/02
  §2.20.3) — the person added,
  the one an interaction was with, the *from* side of a link. Who wrote it is the sentence's
  first word.
- On a row **another member** wrote, that member's own avatar (16px) overlaps the subject's
  bottom-right, ringed in the row's ground — `--bg`, and `--card` while the row is hovered.
  The reader's own rows carry no badge, and a household of one member shows none
  (`offersMemberChoice`, the test that shows the *Who* row). The decision is the pure
  `showsActorBadge` (`src/lib/stream/actor-badge.ts`). The badge is `aria-hidden`.
- A **moment's row is one link to its entry** (`/contacts/{id}/journal#entry-{id}`, the journal
  page where it is read and edited): a tap on the row's empty space or words opens it, and the
  link is focusable with the name *Open this moment*. What is interactive inside — the person's
  name (their journal), a photo, a mention or tag chip, a private veil — keeps its own target
  above it (`.moment-open`, `.moment-cell` in `app.css`; text in the row cannot be selected).
  On a tag's page the entry opens in the journal filtered by the tag, and a search hit for a
  moment opens its entry the same way (`journalEntryHref`).
- A person's removal renders in the stream without an avatar or a link: a neutral icon, who
  did it, and what it says.
- **First-run card** (docs/dev/02 §2.22.3): one card above the stream while the household holds
  nobody but the member — a heading, one line on what Stella is for, and up to three steps as
  full-width link rows (icon in `--primary-soft`, title, one-line hint, chevron).
- A done step keeps its place, muted, with a tick in `--success`.
- When the first-run card shows and which steps are done come from `#lib/stream/welcome`;
  `WelcomeCard` only draws it. It replaces the stream's own empty state rather than stacking
  on top of it.

- **What's new card** (docs/dev/09 §9.5): after an update, one `rounded-app` card on `--card`
  between the capture field and the stream, on a phone above *This week*. Stella's mark, *New in
  Stella 0.1.36*, up to three points, then the link *All news* and one secondary *Got it* at the
  right end; no primary, that stays the composer's.
- Below 40rem the card shows titles only, so a title must stand alone; the sentence and the place
  are behind *All news*.
- After several skipped versions it is still one card, *New since you were last here* with the
  range beneath, one block per version, newest first; the older ones show titles only.
- `WhatsNewCard` only draws it; whether it stands is `HomeNotice` (`home-notice.svelte.ts`).
- **Device-unlock hint** (docs/dev/02 §2.10.1): a card at the top of the stream column, under the
  first-run card when both show — a *Privacy* label, a heading, two lines of body and three
  buttons: **Set up device unlock** (primary), **Later**, **Not on this device** (ghost); the
  `private` icon in a `--primary-soft` disc. On a phone the primary takes its own full-width line.
  An offer, not a warning: no alarm colour, and neither a modal (it would block the page the
  member came for) nor a toast (gone before it is read). While the device prompt is open the
  primary reads *Waiting for your device…* and the others are disabled; set up, it becomes one
  `--success-text` line and *Done*; failed, a `--danger` line above the buttons. When it shows is
  `#lib/privacy/unlock-hint`; `DeviceUnlockHint` only draws it.
- **This week** (`src/lib/calendar/this-week.ts`): one list of what is due, sorted by urgency. A
  to-do is due when its day is seven days ahead or earlier, overdue ones included; a birthday or
  occasion when its day is within fourteen days, today included; an outing when its day is within
  seven days, or whenever it asks whether it happened, whatever its day; a to-do without a day is
  never due. Due items order by days, most overdue first; on the same day a to-do stands before a
  date, a date before an occasion, an occasion before an outing; among one kind on one day the
  input order holds. An outing that asks with no day sorts after the dated items. A to-do past its
  day is *bad*; a date is *bad* on its day without a ready gift, *warn* in one to seven days without
  one, and *ok* with one, on any day; a date with no gift value reads as not ready. An occasion is
  *bad* with more than two people and no gift, *warn* with one or two such people or gifts still to
  buy, and *ok* when every gift is ready; an outing carries no tone. The screen shows the first
  *cap* of them and counts all due ones, so it can say *Show all N*; a cap that is not at least one
  is refused. *next* is the nearest item not due with a day ahead, whether or not anything is due;
  the screen shows it when nothing is due. The screen itself follows in the next change; this rule
  is the only part built so far.

### Why

Eight tags fill about one line beside *All* and *All tags*; the rest are a tap away, and a
household's long tail of once-used tags would otherwise bury the row. Choosing a tag narrows to
moments because nothing else carries one, so a tag beside *Calls & visits* could only be empty.
Several tags combine with *and*, not *or*: each chip narrows further, as the What and Who groups
do, so a filter only ever narrows (the owner's choice, PR #406).

Chip rows on the page took several lines and pushed the stream down, on a desktop as much as
past a phone's fold, so every width has the one button; what is narrowed stays in sight beside
it, so a narrowed stream is never read as a quiet household. A desktop choice closes the box
because it covers the stream it has just changed; the phone's sheet leaves the upper stream in
view. Nothing scrolls sideways because what lies off the right edge of a phone is not read.

Home says without a tap what is overdue, due today and close: one list by urgency, capped, so it
answers on a phone without pushing the stream a screen down. It replaced two folded lines that
had to be tapped open to say anything. The full *To-dos* and *Coming up* stay one tap away, as
muting a date, *Write a moment* and the gift and outing lines live there. The card may name a
private item of the reader's own, as the open rail beside the stream always has. It is absent
rather than empty while there is nothing at all, because a permanently empty panel teaches
people to stop looking, and its rail column goes with it. *On this day* goes last and stays
folded: it is for enjoying, nothing in it asks to be acted on. Folds are not remembered, so Home
always opens on the stream. The rail once followed the stream while nothing was close; since
the stream loads older pages as it is scrolled, nothing follows it any more, so the rail stays
on top (the owner's choice, #503; mockup: https://claude.ai/artifact/Rs9EW821SE9wsKyeQff8LS).

Older days need no time: their heading already says when. A moment names its people in its
text, so an avatar row would say them twice; an interaction's participants are not in its
text, so their chips stay.

Faces are what a reader scans for (§5.1), so a row leads with whom it is about. Read by faces
alone, though, a row could pass for being *by* the person pictured — hence the actor badge on
another member's rows. *You* is what a reader assumes, so their own rows stay plain, and in a
one-member household there is nobody else to tell apart. The sentence already names the actor,
so the badge is hidden from screen readers. A removed person has no page left to link to.

A done first-run step keeps its place so the list never shifts under the reader.

What an update brought is a card and not a sheet, because Stella is released almost daily: a window
would interrupt every day and take the focus from a half-written moment.
