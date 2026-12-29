# Concept: the gift stock (*Geschenkvorrat*)

Status: **phases 1–2 built** (the stock itself: record, change, remove, list, search, archive;
and *Assign…* with *Back to the stock*; their rules now live in docs/dev/02 §2.25.17, docs/dev/03
`gift_stock_item` and docs/dev/05 §5.5.21); phases 3–7 below are still open. Phases 5 and 7 will be
built as part of the approved plan in `docs/dev/concepts/assistant-actions.md` §11: slice 14 sorts a
purchase into the stock and brings the MCP tools. Mockups: `docs/dev/mockups/gift-stock/`
(phone first, desktop too; one HTML file per screen with its two PNGs beside it). Once the owner
approves, the slices below are built one PR each; when a slice is built its rules move into
docs/dev/02 §2.25 (a new §2.25.17 *The stock*), docs/dev/03, docs/dev/05 and §2.28, and this file
shrinks to what is still open (concept retirement, as `docs/dev/concepts/assistant.md`).

All names and data here and in the mockups are invented.

## The wish

The household buys presents ahead — three Lego sets on sale in November, a stack of picture
books, a scented candle for whoever needs one at short notice — and keeps them in a cupboard.
Today Stella can only note a present **for a person**: an idea, then *Bought…* with a place
(§2.25.9). A present bought for *nobody yet* has no home: it is forgotten in the attic, or bought
twice. The owner wants to:

1. **record** such items as a household stock — quick on the phone, while standing in the shop
   or in front of the cupboard;
2. **assign** an item to a person by hand, from the stock or from the person's Gifts card;
3. have the **assistant suggest** whom an item could suit, and what from the stock suits a
   person or their next birthday — from what Stella knows (wishes, interests, notes, age, the
   coming occasions, what they got before);
4. say it in one sentence: *Ich habe 3 Lego-Sets auf Vorrat gekauft* in *Sort it out* adds stock.

## How it reads in one picture

A stock item is **a box of N identical presents with no recipient yet**. Assigning one takes one
present out of the box and makes it an **ordinary bought gift** of that person (§2.25.9) — on
their card under *Ready to give*, on Home's *Coming up* (*Ready: Lego fire station*), by
occasion, with *Mark as given…*, *For someone else…* and every rule gifts already have. The gift
remembers which box it came from. The box counts itself: **free = bought − assigned**, worked out
on read, never stored.

```
gift_stock_item  "Lego City fire station"  count 3   kept: attic, box 3
   ├── gift (Ben, bought, Christmas 2026)          ← assigned
   ├── gift (Mia, given 14 Feb 2027, Birthday)     ← assigned and given
   └── (1 free)
```

## Decisions (self)

Each line: the decision → why (alternatives considered).

### Data model

- **A household record of its own, `gift_stock_item`, not a gift without a person** → a gift
  is a child record of a contact everywhere: its visibility, the surprise rule
  (`giftVisibleTo`), the merge, the archive per person and every index read `contact_id`. A
  nullable `contact_id` would make each of those reads ask *which kind of gift is this*.
  (Alternatives: `gift.contact_id` null; a pseudo-contact *Stock*, which would show in every
  people list.)
- **Shaped like `gift_group`, not inside it** → like a group, the stock item is a household
  record that hands out ordinary gifts and is read through them; unlike a group it has no shared
  time, no shared title editing and no *Who has it?* — the presents are separate objects once
  handed out. Reusing `gift_group` would drag its *change for everyone* semantics onto
  things that are no longer alike. (Alternative: a group with a `count` and no recipients.)
- **Assigning makes an ordinary `gift` in state *bought*** → that state already means *in
  the cupboard, waiting for its day* (§2.25.9) with the place (`stored_at`), the value, *Ready
  to give*, *Coming up*, *For someone else…* and the surprise (D23). Nothing about giving is
  rebuilt. (Alternatives: state *idea* — wrong, it is bought; a new state *from stock* —
  duplicates *bought*.)
- **The gift copies** title, note, link, value and place from the item at assignment and gets
  `gift.stock_item_id` → the gift then reads like any other, and a later edit of the box (*it
  was 2 boxes, not 3*) does not rewrite presents already promised. (Alternative: read through to
  the item, which would make every gift read join the stock.)
- **Count, not one row per piece** → *3 Lego sets* is one line to type and one line to read.
  `count` is 1–99; **free** = `count` − gifts that name the item, in any state, derived on
  read. A box is **used up** when nothing is free and every gift of it is given; it then leaves
  the list for the fold *Given away*. (Alternatives: one row per piece — three identical rows;
  a stored `free` counter — drifts from the gifts.)
- **Given** → *Mark as given…* on the person's card, as ever; the piece was already counted out
  at assignment, so the stock does not change.
- **Back to the stock** → on a gift that came from the stock, *Not bought yet* is replaced by
  *Back to the stock* (*Zurück in den Vorrat*): the gift is removed and its piece is free again —
  with the undo window every removal has (§2.23). Since free is derived, this is `gift.remove`
  with other words, not a new command. Removing such a gift by the trash icon does the same and
  says so (*The Lego set goes back to the stock*): the present still exists. Removing a **given**
  gift of the stock also frees its piece — a removed record was a wrong record — and its toast
  says so. (Alternatives: a separate *unassign* command; a removed gift *consumes* the piece.)
- **For someone else…** (`gift.move`) keeps `stock_item_id`: the piece is still the same.
- **Count runs out** → the item shows *3 bought · none free*, its *Assign…* gives way to the
  people it went to; the count can be raised (*bought one more*) but never set below the pieces
  handed out (refused with *2 are already assigned*).
- **Removing an item** → allowed at any time; its free pieces go, its gifts stay with their
  people as ordinary bought or given gifts, unlinked first (the group's pattern, ADR-134: no
  `ON DELETE SET NULL` on an existing table). The confirm says *The 2 assigned stay with Ben and
  Mia.* Undo as for every removal.
- **One piece per person per item while open** → giving Mia the same Lego set twice is a slip,
  not a wish; the assign sheet shows her dimmed with *already has one*. Once given, a second is
  allowed (the next birthday). (Alternative: free choice; it would double-book silently.)
- **Age hint on the item**: optional `age_from` and `age_to` (*6+* as printed on the box) →
  the one fact the stock has that matching needs and nothing else knows. Read by the
  deterministic shortlist and handed to the model. (Alternatives: a free note only — the model
  could read it, the shortlist could not.)
- **Photo**: one optional photo per item, a `photo` row with the new owner column
  `gift_stock_item_id` (a photo has at most one owner, docs/dev/03 `photo`), seen with the
  item's visibility; a gift from the stock shows the item's photo on its row. (Alternative: a
  photo per gift — a gift has none today, and the picture is of the box, not of the person.)
- **Bought when and where**: `bought_on` (a day, optional, today by default on the phone) and
  `bought_at` (free text: shop or site). The link stays the shop page as on a gift. Price is
  the gift's whole-number `value` in `GIFT_CURRENCY` (§2.25.16), per piece.
- **Visibility**: `shared` (default) or `private` to its author, set on the item; every gift
  handed out takes the item's visibility, and a gift for a member's own person starts as a
  surprise as *Bought…* does (D23, *Keep it from Mama*, ticked for the author).
- **A surprise stays a surprise in the stock** → a piece assigned to a gift kept from Mama
  (`hidden_from_recipient`) is **not counted for Mama**: her stock shows the box with one piece
  fewer, and a box whose every piece is hidden from her is not shown to her at all. So neither
  *assigned to Mama* nor *1 assigned, name hidden* can spoil it. The rule lives in the access
  layer beside `giftVisibleTo` (`stockItemVisibleTo`, `stockPiecesVisibleTo`). (Alternative:
  show *1 taken* — still a leak.)

```
gift_stock_item
  id               text pk
  household_id     text fk → household.id   cascade delete
  created_by       text fk → user.id        who noted it
  visibility       text  'shared' | 'private'
  title            text  required
  note             text null
  url              text null                 http(s) only, as on gift
  value            int null                  per piece, GIFT_CURRENCY
  count            int                       1–99, never below the gifts that name it
  age_from/age_to  int null                  1–150, age_to ≥ age_from
  bought_on        text null                 YYYY-MM-DD, not after today
  bought_at        text null                 shop or site, free text
  stored_at        text null                 the place; offered from the same list as gift.stored_at
  ean              text null                 checked product code (EAN-13 or EAN-8)
  description      text null                 about the article, at most 600 characters
  created_at / updated_at  int

gift.stock_item_id   text null fk → gift_stock_item.id   no ON DELETE; unlinked before removal
photo.gift_stock_item_id  text null                       the item's photo; no fk, as circle_id
```

Indexed on `gift(stock_item_id)` for the derived counts. In the archive (§2.15) as a top-level
`gift_stock`, each gift naming its `stock_item`; an older archive restores without it. A
merge of people does not touch the stock (it holds no person); the gifts are repointed as ever.
The search (§2.9) finds an item by title, note and description in a group *Stock* (`gift_stock_fts`).

### Decided while building phase 1

- **A count is changed in the reader's terms** → the edit form shows the count less the pieces
  hidden from the reader, and the stored count is what they enter plus those hidden pieces. A
  member who may not see a surprise piece can neither spot it by the number nor delete it by
  lowering the count. (Alternative: edit the stored count — leaks the hidden piece.)
- **The count range is judged by the use-case and the form, not by a wire schema bound** → the
  form says *Enter how many, from 1 to 99* in the reader's language; a schema refusal would be a
  bare 400. The wire schema checks shapes only.
- **`gift.stock_item_id` stays out of the domain `Gift` type until phase 2** → nothing reads it
  on a gift yet; the archive, remove (unlink) and the counts read the column directly. (Phase 2
  added it: `Gift.stockItemId`, read by the row's *from the stock* and *Back to the stock*.)
- **The stock's counts come from one subquery** per item (Drizzle `QueryBuilder` with an aliased
  `gift`, the gift visibility rule inside) → the list stays one query, whatever its size.
- **A restore mends rather than refuses** → a count out of range is brought into 1–99 (a count
  above 99 becomes 99, not 1), one below the gifts that name the item is raised to them but never
  past 99, impossible ages or days are dropped, an item without a title is left out and named in
  the report, a gift whose item is missing stays as a plain gift. An archive is a backup; losing
  a household's stock for one bad field would be worse.
- **The tabs are links on the stock page** → `Tabs` takes an optional `href`, so *By person* and
  *By occasion* on `/gifts/stock` lead to `/gifts?view=…`, which opens on that view and keeps
  it; on `/gifts` they stay buttons as before.
- **The place chips** offer the stock's places first, then the places of bought gifts
  (§2.25.9) → one list of where the household keeps things.
- **A failed add reports under its own key** (`stockAddError`) → the sheet reopens with the
  reason while the cards' own errors stay on their card.
- **The palette** gets *Gift stock* (a list, also on a phone's empty Home field) and *Add to
  stock* (in *New*), which opens `/gifts/stock?add` with the form open.
- **The visibility row rule lives in `0054` itself** (docs/dev/03 *Row rules*) → the
  `gift_stock_item_visibility` insert/update triggers come with the table, as it is not released
  yet; a new table holds no old row, so no closing update is needed.
- **The e2e spec stays** (`e2e/gift-stock.spec.ts`) → the owner signed it off.
- **An edit never stores more than 99**: the count the member enters plus the pieces hidden from
  them must stay within 99, else the form gives the plain *Enter how many, from 1 to 99* → a limit
  lowered by the hidden pieces (*from 1 to 97*) would give a surprise away; the rare refusal of a
  number under 99 is the smaller harm.
- **The restore report counts the stock** (*1 stock item added*, *Einträge im Vorrat*) → without
  its line an archive round trip looked as if the stock were not restored; the e2e caught it.
- **Client/server flows each have an e2e** (`e2e/gift-stock-flows.spec.ts`): another member
  sees a shared item but not a private one, on the stock and in search (with the author as the
  positive control); an add kept offline and sent on reconnect; Undo of a removal surviving a
  reload; export and restore bringing an item back with its count and place.

### Decided while building phase 2

- **The occasion is a choice of three, resolved per person on the server** (`stockWhen`,
  `src/lib/gifts/stock-assign.ts`) → *Birthday* is each person's next birthday as `at_age`
  when the birth year is known, else `on_date` that day; *Christmas* is the coming Christmas Eve
  as `on_date` (*Christmas 2026* on the row, not *Christmas at 7*, which ties it to one person);
  *Now* is no when. (Alternatives: the full when picker — too much for a cupboard present; the
  mockup's *Christmas 2027* on 20 December — the coming Eve is the one meant.)
- **A person without a birthday on record is refused for *Birthday*, never quietly given
  another day** → the sheet names them and disables *Assign*; the server says *Lea has no
  birthday on record: choose Christmas or Now.* (Alternative: fall back to *Now* — a silent
  change of what was asked.)
- **All people are checked before any gift is stored** → a refusal for the second person leaves
  no half-assigned box. (Alternative: assign the ones that pass and report the rest — the
  group's *skipped* pattern; for presents in a box a partial success is confusing.)
- **The surprise is not a box on the sheet** → a shared item's piece for another member's own
  person is kept from them (D23) automatically, exactly as `moveGift` does; the author can open
  it on the gift's own *Assign…* or *Edit*. (Alternative: a *Keep it from …* box per person —
  noise on a sheet that can hold several people.)
- **A private item's pieces are private gifts** → the item's visibility goes to each gift; a
  private gift is never a surprise, so none is kept.
- ***Already has one* leaves the person out of the search and names them under it** → the
  person picker has no dimmed rows; a name under the field says the same without a new picker
  mode. The server refuses a second open piece too. Only pieces the member may see count: a
  surprise for them cannot block them, or it would give itself away.
- **The near-occasion list of the mockup (*Coming up in the next 90 days*) waits for phase 3**
  → it is the deterministic shortlist `stock-fit.ts` of phase 3; phase 2's sheet is the plain
  person search.
- ***Back to the stock* is a removal with *Undo*** (`RemoveButton`, `gift.remove`) → free is
  derived, so removing the gift frees the piece; `gift.markBought` with *not bought* refuses a
  stock gift (*goes back to the stock instead*) so no idea keeps a piece.
- **Who gives offers the household's own people** (members' own people the viewer may see) and
  the search; the person's own links (*ties*) are left out because several people may be picked.
- **`stock.assign` is a `change`** → never kept on a device; *Assign* needs Stella, as the
  concept said.
- **The free check and the inserts are not one transaction** → the use-case reads the free count
  through the port, then stores the gifts; two members taking the very last piece in the same
  instant could over-assign by one, which the list then shows as *none free* (free never goes
  below zero) and the count edit refuses to hide. (Alternative: a repository method that checks
  and inserts in one transaction — a gift write inside the stock adapter, for a race a household
  of two does not run.)

### Where it lives in the UI

- **`/gifts/stock`**, the third tab of the gift list: *By person · By occasion · Stock 4*
  (count = items with something free). Reached like `/gifts` (palette *Gift stock*, the Gifts
  card's ⋯ menu) and not in the navigation (docs/dev/05 §5.5.13). (Alternatives: a page of its
  own in the navigation — the stock is visited a few times a year; a section on Home — noise.)
- **The list**: one card per item, newest first, used-up boxes folded under *Given away · n*.
  Each card: photo or the box icon, title, *3 bought · 1 free* (the free count as the chip,
  `bg-success-soft` while something is free), the place with the box icon, *6+*, the value,
  then one line per piece handed out — the recipient's avatar and name (a link), its occasion
  and *given* once given. Actions: **Assign…** (primary on the card) and, with the assistant
  on, **Who could this suit?** (sparkle, ghost). Filter chips by place at the top
  (*Attic · Office cupboard*), only with two places or more.
- **Quick add on the phone**: a FAB *+ Stock* on `/gifts/stock` and the palette's *Add to
  stock* open a bottom sheet: *What?*, a count stepper (1), **Photo** (the camera, `capture`),
  *Where is it kept?* with the places as chips (the existing `giftPlaces`), then *More* folding
  away bought on (today), at, value, ages, note, link, visibility. Saving needs the title only.
  It is a command, `stock.add`, through the outbox like `gift.add`, so it works in the shop
  with no signal; the photo goes when Stella is reached, as moment photos do. On a desktop the
  same form is a dialog.
- **Assign from the stock**: *Assign…* opens a sheet (dialog on desktop): *For whom?* a person
  search whose first entries are the people with an occasion in the next 90 days, soonest first
  (the shortlist below), each with its occasion; *For which occasion?* — chips for that
  person's next birthday, the next Christmas Eve, *Now* — written as the gift's when
  (`on_date`/`at_age`, §2.25.8); *Who gives?* *We* by default, the ordinary giver field
  (§2.25.12); the *already given* hint (§2.25.2) when the person got something by that title.
  Several people can be picked, up to the free count (*For 2 of 2 free*): each gets a gift of
  their own; no gift group is made, since the presents are separate. *Assign* sends
  `stock.assign`, which needs Stella (someone may have taken the last piece meanwhile, as with
  *Vergeben…*).
- **Assign from a person**: the Gifts card's ⋯ menu gets *From the stock…*; with free stock and
  an occasion within 90 days the *Ideas* tab shows one quiet line under its list: *4 presents
  in the stock · Pick one for her birthday* — never a badge, never on Home (the no-nudges rule
  of §2.25.6). It opens a picker of the free items, those whose ages fit first, then the rest;
  picking one opens the same assign sheet with the person set.
- **On Home's *Coming up*** nothing new by itself; the existing *Ready: …* line names a stock
  gift once assigned. The row's gift link (*2 ideas*) leads to the card, where the line above
  stands.
- **The gift row** from the stock wears the item's photo as a small thumbnail and *from the
  stock* (*aus dem Vorrat*) beside the place; its ⋯ has *Back to the stock*.

### The deterministic shortlist (no model needed)

Before and without any model, both suggestion sheets start with a list Stella works out itself,
pure, in `src/lib/gifts/stock-fit.ts` — so the feature is whole without the assistant and
the sheet is never empty while the model thinks:

- **For an item**: the people the reader may see, living and not archived, not the reader's own
  person, with a birthday or Christmas Eve in the next **90 days**, soonest first; an age outside
  the item's ages drops them; someone who already has a piece of it (open) drops out. At most 8.
- **For a person**: the free items whose ages fit them (or have no ages), those bought earliest
  first (they have waited longest), at most 8; an item whose title looks like a gift **given**
  to them (`alreadyGiven`) is marked *already given in 2025* and sorts last.

### The assistant

- **Proposals only.** The model gives one structured answer listing its suggestions; Stella turns each
  into a card with *Assign*; nothing is written until the member taps *Assign* **and** confirms
  the sheet (the same sheet as by hand, prefilled). The model never calls a write. (§2.28.5's
  rule, kept.)
- **On demand.** Only a tap on *Who could this suit?* or *Ask the assistant* asks the model —
  never in the background, never on page load: a local model is slow and the household's GPU is
  shared. (Alternative: precomputed suggestions — a model call per page view.)
- **The use-case** `suggestForStock` in `src/lib/server/domain/assistant/`, on the existing
  `LanguageModel` port, one `complete` call (§2.28.4, ADR-148: temperature 0, thinking off,
  `STELLA_ASSISTANT_TIMEOUT`), two directions:
  - **item → people**: the item (title, note, ages, value) and the shortlist's people **plus**
    up to 12 more the household gives to (anyone with a gift record in the last three years),
    capped at **20** people — never the whole roster, which made *Sort it out*'s prompt grow with
    the household (§2.28.3).
  - **person → items** (with an occasion when opened from one): that one person and the free
    items, at most **30**, as refs `S1…`.
- **What the prompt says about a person**, each read through `access/` as the member, as short
  refs (`P4: Mia, 7, birthday in 56 days`), never ids:
  first name and age (or *about* for an estimate); the next occasion and its distance; the
  kinship to the household where one is known (*daughter of Anna*); open **gift ideas** (titles,
  at most 5) as wishes; gifts **given** in the last three years (titles, at most 5) so nothing
  repeats; the person's **school** stage; and their notes — the newest 5, each cut to 200
  characters — as interests. Not sent: addresses, phone numbers, moments' full text, other
  people's names in those notes beyond the first name, photos.
- **Its answer**: a list of matches `{ person: "P4", item: "S2", reason, occasion? }` —
  a reason of at most 140 characters in the member's interface language (*Wants a fire station
  since the summer; 6+ fits her 7*). A ref Stella never gave out is dropped; a pair the shortlist
  already rules out (age, already has one) is dropped and counted. At most 5 cards, in the
  model's order, under the shortlist as *The assistant suggests*.
- **Private, and kept in the household**: the lookups read as the member, so another member's
  private records and every gift kept from the member are invisible to the prompt as on every
  page; the member's own private notes are **not** sent here (a suggestion card would show its
  reason to whoever looks at the screen with them). A surprise for a member (§2.25.10) is never
  the model's subject for that member: a member's own person is never a candidate in their own
  sheet. With a hosted provider the facts leave the house, as `docs/user/install.md` already
  says for *Ask*. Neither the prompt nor the answer is logged or stored; a sheet closed
  forgets them.
- **Slow or down**: the shortlist is shown at once; below it the assistant section says *The
  assistant is reading…*, from 5 s on *Still reading · 7 s. A local model can take up to a
  minute.* with *Cancel* — the waiting of §2.28.1. *Not reachable*, *took too long* and
  *couldn't be read* are §2.28.4's messages with *Try again*; the shortlist and *Assign* keep
  working in every case. Offline the button reads *Needs a connection* and is disabled. No
  health polling.
- **Reuse**: the prompt pieces beside `ask-prompt.ts` (`stock-prompt.ts`), the answer asked
  for as a JSON schema and checked like *Sort it out*'s (`reading.ts`), the person facts by the `person` read tool's
  handler cut down, the failures mapped by `assistant-failure.ts`.

### MCP tools

New tools in the shared layer (`src/lib/assistant/tools.ts`, §2.28.10), for
`/api/v1/mcp`:

| Tool | Kind | Arguments | Does |
|---|---|---|---|
| `list_stock` | read | `free?` (only items with a free piece), `full?` | the items the token's member may see: id, title, note, count, free, ages, place, value, bought on/at, `ean`, `addedOn`, `description` (cut to 200 characters unless `full`), and per piece the `personId` and gift `id` |
| `suggest_stock` | read | `stockId?` or `personId?` (one of them), `occasion?` | the matching context, not a model answer: for an item (its description whole) the candidate people with the facts above; for a person their facts and the free items. The outside client's own model does the matching — Stella never calls its model from MCP (no double model, no timeout stacked on a timeout) |
| `add_stock_item` | write | `title`, `count?`, `note?`, `place?`, `value?`, `ageFrom?`, `ageTo?`, `boughtOn?`, `boughtAt?`, `ean?`, `description?` | `stock.add`, shared |
| `assign_stock_item` | write | `stockId`, `personId`, `occasion?` (`birthday` \| `christmas` \| `now`) | `stock.assign` — the next birthday or Christmas Eve as the gift's when; a gift for a member's own person starts hidden from them |

In the approved plan (`docs/dev/concepts/assistant-actions.md` §8) the two write tools are the changes
`stock_add` and `stock_give` of `propose_changes`, with the same arguments; the two reads stay tools.

A `read` token lists and calls the read tools only (§2.28.10). Inside Stella the model gets no
tools: it gives a structured answer (ADR-148), and Stella proposes.

### *Sort it out* (*einsortieren*)

Built in slice 14 of `docs/dev/concepts/assistant-actions.md`; what holds is §2.28.14, which wins where this
plan differs: one structured answer instead of `propose_stock_item`, place and value typed on the row, and a free
piece can also be handed over by a sentence.

- A new suggestion kind **Stock** (*Vorrat*, the box icon): `propose_stock_item` `{ title,
  count, place?, value? }` → `stock.add` when ticked. *Ich habe 3 Lego-Sets auf Vorrat
  gekauft* gives one row *Stock · 3 × Lego-Set*; *2 Puzzles und eine Duftkerze für den
  Vorrat* gives two. A count the text does not say is 1. The words that mark it: *auf Vorrat*,
  *für den Vorrat*, *for the stock*, *to keep*, *stocked up* — and a purchase that names nobody.
- A purchase that **names a person** (*für Mia gekauft*) stays what it is today, a gift idea for
  Mia (§2.28.2); a stock row carries no person in this slice. (Alternative: stock add and assign
  in one row — two commands, one of them online-only, behind one tick.)
- The moment starts **unticked** when every suggestion is a stock item, as for person facts
  (§2.28.1): *I bought three Lego sets* is no moment about anyone.
- The row shows title, count (editable stepper) and place; the price *(29.90)* stays in the
  title unless it reads as a whole amount, then it is the value.

### Phased plan

Each phase is one PR, test-first, with its UI and docs (docs/dev/08 §8.10). Models as the
orchestrator names them; a larger model where judgement over existing rules is the risk, a
smaller one where the pattern is set.

| # | PR | Scope | Model | Why that model |
|---|---|---|---|---|
| 1 | `feat(gifts): a household stock of presents bought ahead` | `gift_stock_item` table + migration, `gift.stock_item_id`, access rules (`stockItemVisibleTo`, pieces hidden by a surprise), repository, commands `stock.add`/`stock.edit`/`stock.remove` (outbox for add), archive + restore, search; `/gifts/stock` list and the add sheet/dialog (no photo yet); docs §2.25.17, 03, 05 screen | Opus | new table, access-layer surprise rule and archive — the parts where a missed rule leaks a surprise |
| 2 | `feat(gifts): assign a present from the stock` | `stock.assign` (several people, when, giver, surprise D23), *Back to the stock*, the counts, *already has one*, the gift row's *from the stock*; assign sheet from the stock | Opus | touches `gift` invariants (state, move, remove, giver) across many existing paths |
| 3 | `feat(gifts): pick from the stock on a person's card` | ⋯ *From the stock…*, the quiet line on *Ideas*, the picker, the deterministic shortlist `stock-fit.ts` for both directions | Sonnet | pure function + UI on an established card pattern |
| 4 (built) | `feat(gifts): a photo for a stock item` | `photo.gift_stock_item_id`, upload with `capture` on the phone, thumbnail on the stock card and the gift row, archive | Sonnet | follows the existing photo pipeline closely |
| 5 (built) | `feat(assistant): sort a purchase into the stock` | `propose_stock_item`, the *Stock* review row, the moment unticked for stock-only texts, demo stand-in | Sonnet | a new propose kind in a well-tested loop; the recorded prompts are the risk, not the code |
| 6 | `feat(assistant): who could this present suit` | `suggestForStock` (both directions), `stock-prompt.ts` with its answer schema, the suggestion sheets with waiting/failure states | Opus | prompt design, privacy of what is sent, ref validation — judgement-heavy |
| 7 (built) | `feat(api): stock tools on the MCP endpoint` | `list_stock`, `suggest_stock`, `add_stock_item`, `assign_stock_item`, read-token refusal tests | Sonnet | the endpoint and token scopes exist; mapping tools onto commands is mechanical |

Phases 1–2 are the feature without the assistant and are worth shipping alone; 3–4 can go in
either order; 6 needs the assistant and comes after 2.
Phases 5 and 7 are not PRs of their own any more: both are in slice 14 of
`docs/dev/concepts/assistant-actions.md`.

## For the owner to look at with the mockups

These are decided and logged here, but the owner may want to change them while reviewing:

- **Tab name: *Stock* / *Vorrat*.** Short, fits the tabs, and matches the owner's own word
  (*auf Vorrat*). *Cupboard* / *Geschenkeschrank* was rejected because it names a place, and
  the stock can be spread over several.
- **No *For: Mia* field on the add sheet.** A present already bought for one known person is
  a gift idea set to *Bought…* (§2.25), not stock. Offering both would give two ways to record
  the same thing.
