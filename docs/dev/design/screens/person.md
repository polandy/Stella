## 5.5.2 Person page

### Intent

A reader opens a person's page to answer questions in a fixed order: who this is, who they
belong with, what was taken; then what happened and what was written down; last, where
somebody else named them. The one thing they most often came to *do* is write a moment about
the person, and that never leaves the page. Keeping the record tidy (archive, merge, delete,
"this is me") is rare and stays out of the way.

### Rules

#### Layout

- One column of full-width cards, at most `66.25rem` (about 1060 px), in a fixed order: the
  identity card, then **People · Photos · Activity and Notes · Gifts · Outings · To-dos ·
  Mentioned in**, with the *Next with …* block between the identity card and People.
  No page tabs (the Gifts and Outings cards have tabs of their own, inside them; Gifts ends with *Gives*, docs/dev/02 §2.25.15).
- The cards keep one order on every person. What is pressing reaches the top through the
  *Next with …* block, not by moving a card: a page whose order changes from person to person
  has to be searched each time.
- Activity (about 1.4 parts) and Notes (1 part) stand side by side from `lg`, and stack below
  it with Activity first.
- Each card carries its own count where the count is exact, its own `+ Add` disclosure (§5.7),
  and an **anchor** (`#section-relationships` and friends). The passive references of docs/dev/02
  §2.20.1 link to them, and a form action redirects back to the card it acted on.
- A bookmark holding the old `?tab=` is answered with the card it meant.

#### Next with …

- A card without a fold or an add button, directly under the identity card, headed *Next with
  {first name}*. It stands only while something is ahead: no empty state.
- It lists open to-dos with a day (however far off, overdue ones too), this person's dates
  within 60 days (muted ones left out, as on Home) and outings with a day ahead, or passed
  and still asking whether they happened (for a week, as on Home). The most pressing first:
  by day, then to-do, date, outing (`personAhead`, `src/lib/calendar/person-ahead.ts`).
- Four rows at most; the rest is one muted line, *and n more further down*.
- A **to-do** shows its title and *today*, *tomorrow*, *by …* or *was due …* (overdue in
  `--danger`), with the card's tick at the right end: the same action and *Undo* toast. A
  ticked row stays struck while its toast stands, and a refusal is said here and on the card.
  Changing and removing stay on the card.
- A **date** is Home's date row without the face, titled by the occasion alone (*Birthday*,
  or the date's own name), and leads to the Gifts card.
- An **outing** shows its title and its day as Home words it, or, once passed, the Outings
  card's chip, and leads to that card.
- *Why:* what is ahead with somebody is the first question on opening their page.

#### Identity card

- `IdentityCard` lays itself out by **its own width**, not the viewport's (§5.4): narrower
  than 48 rem it keeps the phone layout — the portrait beside the name, the actions
  across the width under them — and from 48 rem it is the wide one, the portrait in a column
  of its own and the actions top right. A tablet held upright, its sidebar shown, gets
  the phone layout; a landscape one too, since the name column there would be too narrow.
- It opens with the portrait: the avatar uploader as a square with rounded corners, 168 px
  in the wide layout, 88 px in the narrow one. It is the way to change the picture.
- Then the name and the description, both editable in place. The name wraps **on words**,
  never inside one unless a single word is wider than the card. The description wraps to two
  lines on a phone and shows in full from `md`; it is never cut off at one line.
- A former name and the last-name chips sit under the name; the **You**, **Private** and
  **Archived** markers beneath them. A tapped chip saves at once under the shell's activity
  indicator and steps aside until the reloaded name replaces it; its toast carries **Undo**,
  and the *Brunner too?* offer appears in its place (docs/dev/02 §2.2.4.6). A changed last name
  brings the same panel with a ticked row per relative still carrying the old one, ticks on
  the right (docs/dev/02 §2.2.4.7).
- The **You** chip is `--primary-soft` on `--primary`; *Archived* is a quiet chip beside
  *Private*.
- Then a small labelled grid of **facts**: two across, four once the facts' column is
  36 rem wide (its own width again; on a phone and an upright tablet two), and one alone
  while the column is under 23 rem (a 360 px phone). A value wraps on words, as the name
  does, but an age or a span of years (*· 43 years*) never splits: the line breaks before
  its dot. It is the
  card's **only reading surface** and holds **only what the record has**:
  - the birthday with the age (from the dates, else the profile; *Age · about 34 years* with
    a quiet *· around 1992* for an estimated year, *Born · around 1940* once they have died);
  - **Died** after the birthday, with the day or *Day not known*, and no age anywhere (docs/dev/02 §2.13.6);
  - **every other date** as a fact of its own with the years since (*Hochzeitstag · 13 June
    2009 · 17 years*);
  - the addresses among the contact details, one line each, each with a quiet *Map* link (OpenStreetMap, new tab), and each shared home's line with
    *lives with …* under it in the small muted type, every name a link;
  - the job's short form;
  - the last contact, **only when there is one**; it follows the Activity card and is read
    only;
  - the circles as chips with their role, across the full width, ending in a dashed **+**
    chip (*Join a circle*).
- **Each fact is edited where it is read**: the fact is one button the size of its cell,
  ending in the faint pencil every in-place value carries (§5.7, *Where to edit*). Tapping it
  opens its editor in its place across the grid's width (§5.7, *Fact editors*): any date the
  one dates editor, the address its editor, the job its two fields, the **+** chip the circles
  editor under the chips.
- In the address editor **the frame is the address**: each address, and a new one being added,
  stands in a primary frame of its own holding everything about it, and *Add another address*
  and *Cancel* — which concern the list — sit below the frames. A **shared home** comes first:
  its label beside *Shared · 3 people*, the line, the housemates as chips whose × moves that
  person out (with undo), and *Moved out* — spelled out beside its icon, since a lone × would
  read as *remove the address*. A changed line opens the sunken box under the field with
  *Everyone here — …* preselected and *Only for …*, so the one consequential choice is made
  where it is caused, not in a dialog.
- *Also lives here …* is a dashed **+** chip after the housemates, as the circles' **+** follows
  the circle chips — who lives there and who joins are read in one place. While nobody else
  does, it stands spelled out under the address. Every address carries its own, so there is no
  *which address?* choice. It opens the picker in a sunken box in that frame, and asks about a
  different own address in the same box after the first *Add*, rather than on every chip while
  picking.
- The dates editor holds each date's kind, day, *year unknown*, whether it repeats and whether
  it shows on Home. The profile's birthday has a **fixed line** at the top, also when there is none (*Birthday ·
  not entered · Enter*): the value reads *14 March 1990 · 36 years*, *14 March · about 34 years*
  or *about 34 years (around 1992)* — the date never breaks over lines on a phone, where the
  label sits above the value — with a pencil and a × (undo window, docs/dev/02 §2.23) and, under it, the
  tick *Show birthday on Home* (only beside a day). The pencil swaps the line for a form in place — day,
  month, year if known, *or age*, the tick *The age is only estimated*, a live reading of what saving
  keeps (or, in `--danger`, what is wrong: no such day, a short year, an age that is no whole number),
  *Cancel* and *Save* — and the section's header does not move. A refusal (*The birthday was changed
  meanwhile*, docs/dev/02 §2.13.2) stands under the form, which starts again on the stored birthday; a
  birthday saved out of reach waits under the line as a dashed chip (*Not sent yet*). During the × undo window the line reads
  *not entered* with no button and no tick; a deceased person's line shows no age and no tick. Below the line stand the other
  dates, whose names wrap rather than being cut off; a kept *Other birthday* is one of them
  (docs/dev/02 §2.13.2, ADR-152). There is no reminders screen: upcoming dates are Home's *Coming up* band (§5.5.1).
- Under the dates stands the quiet button *Died …*. It opens the day, which may be left out, over one line that says what
  follows; once recorded, a line with the day carries *Change the day* and *Not deceased*, both
  ghost buttons (docs/dev/02 §2.13.6). A refused *Not deceased* says why directly under that line.
- Below the facts come the **rows** that have no fact (§5.7): Contact (without the addresses),
  Tags, How we met — two abreast at the same width
  as the four facts. A row folds and unfolds in place with the app's
  one motion (§5.11).
- What the record does not hold yet collapses into **one quiet button that names it**: the
  first three missing of *address, birthday, job, phone, email, tags* (and *circles*), e.g.
  *Add address, phone, email …*.
- Pressed, that button brings the empty facts into the grid in their places as **dashed
  slots** (*Address · + Add*, each opening its editor) and the empty rows below, and hands the
  cursor to the first.
- A fact or row emptied during a visit stays where it was, as a slot.
- Gender is not on the card; it is set in the name editor, or while adding someone behind
  *More*.
- **Three actions** in one row: *Write* (primary, named *Write a moment* to a screen reader;
  in German *Festhalten*, which its name *Moment festhalten* contains),
  *Gift idea* and *To-do* — what a member does most often with a person. None leaves the page:
  *Write* opens the moment composer at the top of the Activity card, the other two open the add
  form of the Gifts and To-dos card with the cursor in its title, and the page glides there. A
  form already open keeps what was typed and takes the cursor again; a Gifts form open for
  another kind becomes the idea form.
- Each is a link (the journal, `?gift=idea`, `?todo=new`), so without script the page comes
  back with the asked form open (the composer's link goes to the journal).
- On the phone layout the three share the card's width, 44 px high and equally wide, unless a word needs more
  than its third (*Geschenkidee*). Below 360 px all three drop their icons.
- A framed **⋯** (`MenuButton` with `look="button"`) — in the card's top right corner on the
  phone layout, where the three need the whole row (below 360 px in a strip of its own above the
  name, so no word of it breaks), and after them on the wide one — holds, in order: *Log contact*,
  *Brief before a visit* (§5.5.17), a divider, *This is me* / *This is not me*, *How are we connected?* (opening the People
  card's picker), *Archive* / *Bring back into the lists*, and, for an admin only, *Merge
  someone into this person* and *Delete for good* (last, in the danger colour).
- Archiving, merging and deleting open a **confirm step** on the card, unfolding under the
  actions (§5.11): a sunken panel saying what it does, its button and *Cancel*. For a deletion
  *Cancel* reads *Keep them* and takes the cursor.
- A merge the server refuses says why inline, above the buttons, with the picker still filled:
  a shared person cannot be merged into a private one (docs/dev/02 §2.2), and the sentence names
  both and what to change.
- A deletion the server refuses reopens the step and says why inline, above the buttons: it would
  give a member's surprise away (docs/dev/02 §2.25.11).
- The name and the job glide into their editors and back the same way.
- On a phone the three actions span the card under the portrait and name.

#### Record keeping (the ⋯ menu)

- **Archive** (docs/dev/02 §2.2) is only a ⋯ entry, its consequence said in its confirm step;
  never a button beside the three actions.
- **Died …** (docs/dev/02 §2.13.6) stands directly above *Archive*, with one label whether or not a death is
  recorded, so the menu never changes shape. It opens the dates editor on the death form, or on the recorded
  line (*Change the day*, *Not deceased*) when a death is on record. The form names the marriage or
  partnership that ends with the death, only when one still holds.
- **This is me** (docs/dev/02 §2.1.3) reads *This is not me* once set; it marks the same person
  as Settings' *You* section (§5.5.7). Exactly one person in the household can wear the
  **You** chip — here and beside their name in the People directory.
- **Merge** is admin only. Its confirm step holds a person search select and one button
  (docs/dev/02 §2.2). A *same person?* link (`?merge=<id>#merge`) arrives with that step open. The
  survivor is always the page you are on; the form asks one question, *who is the same
  person?*
- **Delete for good** is admin only and two steps — the entry, then the confirm step — not a
  `RemoveButton`, and has no Undo. The confirm step spells out what goes with them and carries
  the only `variant="danger"` button on the page.

#### Jump bar

- `JumpBar` is a row of five links, *People · Photos · Activity · Notes · Gifts*, each with its
  card's count where it has one (none for the paged Activity, none for Gifts — whose count is
  on its *Ideas* tab — none for a count of nothing). *Mentioned in* is not in it, nor is *To-dos*:
  a sixth link does not fit a phone's row, and an open to-do with a day already shows in *Next
  with …* under the identity card. The five it
  links stay at zero — as one line, at the least —
  since that is where their *+ Add* is; the bar's tests hold it to the empty-card rule.
- It shows **only once it sticks**: it hangs from a zero-height sticky slot that takes no room
  in the flow and sticks at the bar's own height, so it sticks — and fades in (§5.11's fade) —
  exactly when the identity card's bottom passes under its foot (`barVisible`).
- It sits at the top of the scroller on a translucent page-coloured band with a
  `--border-subtle` hairline below, full bleed across the page's padding.
- While hidden it is `inert` and lets taps through.
- The card being read wears the selected-pill look (`aria-current`): the last card whose top
  has passed under the bar; of two side by side, the first; at the foot of a page that cannot
  scroll further, the last card on screen (`src/lib/people/jump-bar.ts`).
- On a phone the five spread across the width, each as wide as its label — five even columns
  cut *Menschen 7* and *Geschenke* short at 412 px — and only a label that still does not fit
  is cut short; a left-aligned row from `sm`.
- It sticks to the shell's scroller, so the phone's sliding top bar (§5.4) takes it along. The
  scroller's `scroll-padding-top` is the bar's height, so a jump, a `#section-…` link and
  keyboard focus all stop below the bar. The bar's own links sit in that strip, so each one's
  scroll margin moves it down by the bar's height: the cursor arriving on one leaves the page
  where it is, instead of scrolling it back to where the bar rests and hides.
- A tap glides to the card by the rule an opened form follows (§5.11), hands the card the
  cursor (`tabindex="-1"`; the card is named by its heading) and writes its `#section-…` into
  the address without a second scroll.
- The links stay plain anchors: without JavaScript, in a new tab or copied they jump as
  anchors do.
- The tapped card stays marked through the glide and after it — beside another card or at the
  foot of the page too — until the reader scrolls on their own (wheel, touch, a click, a
  scrolling key; `markedSection`, `scrollsThePage`).

#### People card

- A **compact list grouped by kind** — *Family* (partners included), *Friends*, *Work*,
  *Other* — each under a small uppercase heading with its count.
- Every person is a tile: a 36 px avatar, the name (two lines at most) and, under it in the
  subtle colour, **what they are to this person** (*Wife*, *Son*; docs/dev/02 §2.4), then
  *former* or *widowed*, *how they connect* and *since <day>* (the years, *1988–2021*, once it
  has ended), cut short on one line. The face and the name are one link.
- A quiet dagger (†, `--fg-subtle`, `DeceasedMark`) follows the name of somebody who has died,
  on entered and worked-out tiles alike; the link's name says *(deceased)* for a screen reader.
  Their entered tile's avatar is paler, as on the map.
  The page's own name carries none. A widowed tie keeps its place, right after a current
  partner; the tile's box is the same whatever the line says, and the
  dagger takes no width: it hangs in the gap beside the name, so no name wraps because of it.
- The list takes the card's whole width under the map: two columns on a phone, three and then
  four (from a 48 rem list) as its own width grows — container queries, not the viewport.
- **The fold**: past six entered people the card shows the first six in group order, behind
  one ghost **Show N more** / **Show fewer**.
- While the card folds, every worked-out relative waits behind *Show more*; none takes a
  folded place.
- *N* counts everybody hidden, entered and worked out; the wording stays *Show N more* when
  only worked-out people are left.
- A fold that would hide fewer than two people (entered and worked out together) does not
  happen; everything shows.
- Under the folded tiles a **collapsed line** names every group hidden whole with its count,
  the worked-out block last (*Friends · 3 · Work · 2 · Also related · 5*), in the groups'
  heading style, each a quiet dashed-outline pill, the worked-out one with its icon. A group
  partly shown is not repeated.
- Each pill is a button (*Show Friends · 3*) that unfolds the whole card — there is one *Show
  more* state, no fold per group. Once the glide has settled the page brings that group into
  view (only the shell scrolls, §5.11), tints it briefly (not under `prefers-reduced-motion`)
  and puts the cursor on its heading. The rules are `foldPeople` and `workedOutShown`
  (`src/lib/relationships/people-groups.ts`).
- Unfolding and folding glide (§5.11): the list's box grows over the rows that came, *Show
  more* rides on its lower edge, and after *Show fewer* the page follows the button if it
  went past the top. Edit mode unfolds everything and glides the same way.
- At 320 px the card's actions stay inside the card: where they do not fit beside the title
  they wrap under it, at their full size, as in every card's header.
- The header holds three quiet controls: **Edit** (pencil; *Done* with a check while on), an
  icon-only **+** for *Add relationship* (`Section`'s `iconAdd`; the form opens under the
  header), and a framed **⋯** (`MenuButton`, `look="button"`) with **How are we connected?**,
  **Check relationships** and **Open in the map**.
- While the add or edit form's type is *Parent of* or *Child of* it shows the parent kind as a
  segmented pill (`ParentKindField`: *Biological · Adoptive · Foster · Step*, a radio group with
  a legend) and one hint line on the chosen kind, before the description field (docs/dev/02 §2.4).
- *How are we connected?* opens a person picker in the card — the same one every other "which
  person?" question on the page uses — with *Trace it* and *Cancel*, and hands both ends to
  the explorer, which traces the chain on arrival. The identity card's ⋯ opens the same picker.
- **Edit mode** is the card's, not a row's: it unfolds the list and gives each row more width
  (one column on a phone). Every entered row gets a pencil — revealing the type, *how they
  connect*, *since*, the status and *until* in place, across the grid under the tile, with
  *Save* and *Cancel*; a widowed tie shows no *until* while *widowed* is chosen, and
  *how they connect* has a row of its own, so the field coming and going moves nothing — and the standard remove-with-undo; every worked-out row gets its *Confirm* /
  *Actually the child …* action. Outside edit mode the rows are quiet.
- Below the list, **Also related · worked out, not entered** (docs/dev/02 §2.4.1) carries the
  derived relatives as tiles of the same shape, quieter: a divider and its own heading, a
  dashed ring round a faded face, the name in the muted colour, the term and *via* beneath.
- Each worked-out action stores the row and so takes it out of the block in place, without a
  reload: **Confirm** for a term that says what it is; for a *step* relative **Actually the
  child / the parent / a sibling**, storing the direct link instead.
- After a link is added, an **Also true?** panel sits above them with what it implies, one
  *Add this too* per line — never a checkbox list. Its rows behave as on *Check
  relationships* (§5.5.8).
- While the person has no links, a `compact` `EmptyState` (§5.5.10) stands in place of the
  map.

#### The map

- The **map** is the same explorer the graph route runs, this person locked in the middle, a
  reach of two hops (§5.8). On every width it is a **preview** across the card's top, under
  the header; the live canvas waits until it is asked for.
- The preview is a picture the server draws (`EgoGraph`), with no links. On a **phone**
  (below `sm`) a 9.5 rem strip, the people in a flattened ring, every face under or over its
  **first name** — over in the upper half, under in the lower; past eight places the last is a
  *+N* disc for everyone else (`namedRing`, `src/lib/graph/layout/named-ring.ts`). There the
  two corner icons stand one above the other, and the ring is centred in the room left of
  them, so no name runs under them and a 360 px phone still shows every name whole. **Wider**, a 7.5
  rem strip with the people in a wide fan, half to either side in two staggered rows, every face
  under or over its **first name** (`stripFan`, `src/lib/graph/layout/strip-fan.ts`).
- In both, every face is drawn as on the map (§5.8): the person's own avatar disc, this
  person's ringed in the primary colour, and each line in its relationship category's colour,
  so nobody changes colour when the live map takes over. The line to somebody joined to the
  person by **former** links alone is thinner and dashed, as on the map; one current link
  beside a former one keeps it solid.
- Both are drawn at their own size and centred: a narrow card crops their ends rather than
  shrinking the names.
- In its bottom-right corner sit two icon-only controls, each a 44 px target around a 32 px
  card-coloured disc, named for a screen reader and with a tooltip.
- **Enlarge map** (expand icon; the whole strip is that button) grows the same explorer
  **inside the card**: full card width; on a phone `100dvh − 12.75rem` tall (at least 20 rem),
  wider up 24 rem; with its Filter and Arrange controls and an icon-only **Shrink map** in the
  map's own toolbar, just left of its full-screen icon and drawn like it. Its *Tree*
  arrangement is the graph route's (§5.5.5, §5.8): roles towards this person under every
  name — *Father, Grandmother, Cousin* — and the family lines at right angles. The strip is
  never a tree.
- On a phone the enlarged height leaves the top bar, the jump bar, the tab bar and a strip of
  page in view.
- The way there and back is animated: one frame holds both, its height glides between the
  preview's and the enlarged height on `--motion-expand` / `--ease-standard` (§5.11), with
  `contain: layout` only while it moves.
- Growing, the drawing rides in the middle of the frame and the preview's icons fade out. The
  live map is mounted only once the height has arrived, at its final size, so the canvas is
  framed once and never resized. The drawing fades out (`--motion-fade`) only when the map has
  drawn itself; there is never a blank frame.
- Shrinking, the drawing and its icons fade back over the map while the height glides down;
  the map goes once the height is there.
- The card's top holds still while the frame changes under it. The page follows smoothly where
  it must: on a phone to the frame's top as it grows (wider up only as far as it takes to show
  it), and to the preview once it has shrunk.
- Under `prefers-reduced-motion` the switch is instant — height, fade and scroll.
- Which layer shows when is `mapLayers` / `phoneMapAfter`, driven by two signals: the height
  arrived (the frame's own `transitionend`) and the map drew (`GraphExplorer`'s `onReady`).
- Focus moves to *Shrink map* once the live map shows (it stays on *Enlarge map* until then)
  and back to *Enlarge map* on shrinking. The reader stays on the person's page.
- **Full screen** (the explorer's own icon, right of *Enlarge map*) is a link to the graph
  route. With script and full screen available it mounts the explorer and opens it full
  screen in the same tap (§5.8, §5.5.5), framed for the full screen once its frame has grown;
  leaving full screen brings the preview back. The enlarged map's own full-screen button frames
  it afresh both ways, unless the reader has moved the view (§5.8). Which
  view follows which tap is `mapViewAfter` (`src/lib/graph/phone-map.ts`; every width runs it).

#### Activity card

- **Activity** is the merged timeline of docs/dev/02 §2.23: journal entries, touchpoints, gifts and
  done to-dos in one
  order, a rail with a dot per item coloured by kind (§5.6), the author's name beside the kind
  (*you* on your own items), and *Show earlier* paging back through both sources. It is paged,
  so it carries no count.
- Its header holds *Log contact* as a quiet ghost button, opening the card's own form, and
  beside it *Open journal* (book icon), leading to the journal page. A moment left unsaved there
  opens that page's form again (docs/dev/02 §2.20, *Moment form* §5.7); nothing of it shows here.
- The top of the card holds **one form at a time** (`StorySection`,
  `#lib/people/story-forms.ts`): the moment composer or the log form. Opening one folds the
  other away (§5.11) and keeps what was typed in it until it is saved or cancelled.
- The composer is Home's `MomentComposer` with an `anchor`: a non-removable chip with the
  person's avatar and name, *· goes to Markus's journal*, above the serif field; the sharing
  switch, the photo button, the day pill, *Cancel* and *Save* below.
- Under the anchor chip a quiet line offers the anchor's home — *＋ Sandra, Lea & Tim · live
  with Markus* — and *＋ Person*; a tap adds removable chips, and the anchor line then reads
  *· goes to 4 journals*. Offered, never preselected (docs/dev/02 §2.20.3). A moment about several
  people names the others under its kind line, *with Sandra, Lea and Tim*.
- The composer's field grows with its text, and *Focus* above it lets it fill the window (*Composer in
  Focus*, docs/dev/05 §5.7); saving leads back to the card. Escape in Focus leaves Focus, in the card
  it cancels.
- *Write a moment* unfolds the composer, brings the card into view the way every card form
  opens (§5.11: a card low in the view or off screen glides its top to just under the top
  bar) and puts the cursor in the field. Pressed while the composer is open, it only does the
  last two. *Log contact* opens the same way.
- *Save* folds the composer away and the moment heads the timeline, with the *Saved* toast.
  *Cancel* or Escape folds it away, and a draft with words in it is offered back by the
  toast's *Undo*.
- While the composer is open for somebody with no activity yet, the empty state steps aside.
- Moments kept on the device while Stella is out of reach stand above the timeline, beside
  the kept logs.
- A moment's `#tags` read as small chips in their colour, each leading to this person's journal
  filtered by it (docs/dev/02 §2.20.2). The journal page carries the filter itself: a row of chips
  — *All* and each tag on this person's moments with its count — above the timeline, the chosen
  ones filled, a line *3 moments with #hike · Show all* while it filters. Chips toggle; several
  chosen show the entries carrying them all (*1 moment with #hike + #lake*).
- A given or received **gift** (docs/dev/02 §2.25) is an item of its own, read from the gift: the
  gift icon and `--kind-gift` (theirs alone since the touchpoint kind *Gift* went, docs/dev/02
  §2.25.4), labelled *Given* or
  *Received*, its title a link to the Gifts card and its occasion beneath. It offers no
  remove button — a gift is changed and removed on its card.
- A **done to-do** (docs/dev/02 §2.26.5) is an item of its own on its tick day: the check icon in
  `--success`, labelled *Done* with the member who ticked it, and beneath a ticked native
  checkbox (`accent-primary`) inside the `<label>` of its line. Unticking disables the box until
  Stella answers, then the item leaves with *Open again: …*; a refusal keeps it ticked and the
  toast says so. *Remove* is
  offered to whoever sees it, and its cross stands beside the line, centred on it, as on the
  card — not in the kind line; there is no *Edit* — it is rewritten on the card once open.
- An item's ghost icon *Edit* (pencil) and *Remove* (cross) sit at the end of its kind line,
  shown on hover or keyboard focus and always on a touch screen (`pointer: coarse`), which
  has no hover. *Edit* is a touchpoint's, for its author alone (`canEditAuthored`, docs/dev/03
  §3.7): the touchpoint glides into the log form's fields in place (`Swap`,
  `InteractionEditor`) — kind, day, title, details and *Who else was there?*; visibility stays
  out — and *Save* closes it with *Saved*. A moment's author gets the same pencil: the moment
  glides into the journal page's own editor (`JournalEntryEditor`, one component for both) —
  title and text with the @-picker, and the *About* row of people chips (the last one has no ×,
  docs/dev/02 §2.20.3), its photos as square thumbnails, each with a × to take it off, and the bar
  (*Moment form*, §5.7); day and visibility are words. A × only marks a photo (*1 photo goes when
  you save*, with *Undo*). New picks show dashed until saved. *Cancel*, or the pencil again, closes
  it, with *Changes discarded · Undo* when something was changed. One item is open at a time.
  *Focus* above the text lets the editor fill the window (*Moment form*, §5.7); saving or leaving
  leads back to the item. Online only.

#### Gifts card

- After Activity and Notes, full width (docs/dev/02 §2.25). Its header: *+ Given* (ghost), the
  card's own *+ Idea* disclosure, and a ⋯ menu holding *+ Received*, *Record several…* and *From the
  stock…* (§5.5.21). No count in the header.
- Three tabs in the segmented-pill look of the Immich page: *Ideas · n* (the open ideas,
  counted), *Given*, and *Received* only once there is one; arrow keys move between them.
- A row: a square icon tile (a light bulb in `--accent-yellow` for an idea, the gift in
  `--kind-gift` otherwise), the title, *day · occasion* — on an idea instead the quiet
  *Added 3 October 2026* (`text-xs`, `--fg-muted`; the day named like every day on the page, in
  the reader's time zone) — the note, then *noted by …* · *Link* ·
  *private* in the subtle line; the pencil and the remove cross on the right. An idea's
  *Mark as given…* (German *Verschenkt …*) stands under its text, so a phone keeps the title on
  one line — an outlined `secondary` button, since every idea carries one and a list of filled
  buttons would shout over the card's own add actions.
- Given and Received are grouped by year under uppercase dividers (the list-divider style,
  §5.4), newest first.
- The add form opens at the card's top like every card form: *Idea for Hilde* asks *What?*,
  with *Note or link* folded away (it holds the whole-number *Value*, with the instance's currency
  beside the field, and a row shows it after the title, §2.25.16); *Given to Hilde* and *Received from Hilde* add the day
  (today) and the occasion chips *Birthday · Christmas · Anniversary · Other…* (a pressed chip
  pressed again lets go; *Other…* opens a field). Shared/Private radios, *Save*.
- Pressing an occasion chip — in an add form, a rewrite or *Mark as given…* on a gift far down
  the card — leaves the page and the row where they are.
- Under *What?* the *already given* hint (docs/dev/02 §2.25.2): `text-xs`, `--fg-muted`, led by a
  small gift icon in `--kind-gift`. Muted, not a warning colour, because it is a hint and
  not a fault; a polite live region outside the label, so it neither renames the field nor
  cuts into the typing. Not on *Received from*.
- Arriving with `?gift=idea` (the palette's *Gift idea for …*) opens the idea form as if
  *+ Idea* had been pressed — on a navigation, not on a reload of the page's data after a save.
- *Mark as given…* opens a small sunken box under the idea: *“Teapot” given*, the day, the
  occasion chips, *Cancel* and the filled *Mark as given* (German *Als verschenkt eintragen*). The pencil rewrites the row in place with the
  add form's fields; only the author is offered Shared/Private.
- Removing follows the undo window of docs/dev/02 §2.23.
- *Idea for Hilde* adds *When?* under *What?* (docs/dev/02 §2.25.8, `WhenPicker`): the chips
  *Now · From age · For a birthday · Christmas at age · On a day · Later* in the occasion chips'
  look, *Now* chosen.
  An age opens a round −/+ stepper with the age between; *On a day* opens *Christmas YYYY* quick
  picks and the day field. Without a birth year the three age chips are disabled (`opacity-50`)
  and one muted line says why, ending in the link *Estimate age*, which opens the identity
  card's dates editor (`?edit=dates`). Under it all a polite live line, `text-xs`, `--fg-muted`
  — `--danger` while the choice cannot be kept — says what the choice comes to.
- An idea with a time carries a small chip under its title (`WhenChip`: `bg-primary-soft`,
  `--primary`, calendar icon): *From age 8*, *For the 10th birthday*, *Christmas 2027*, *Later*.
  Waiting ideas sit under the open ones behind the fold *Later · n* (the year-divider style, a
  chevron, collapsed), slightly faded, soonest first. They are not in the tab's count; with
  only waiting ones the tab says *Nothing due yet. The ideas for later wait below.*
- Within 90 days of its day an idea is back among the open ones and its chip says how near:
  *For the 6th birthday · in 34 days*, *· tomorrow*, *· today*. A passed occasion, or a *later*
  idea at its yearly look, turns the chip `bg-warning-soft` (*For the 6th birthday · passed*)
  and puts a small `bg-warning-soft` box under the row (`GiftWhenAsk`): *The occasion has passed.
  Still current?* or *Noted for later. Still current?*, then three small outlined buttons, *Keep
  as idea*, *New time* (opens `WhenPicker` in the box with *Cancel* and *Save*) and *Remove* (the
  undo window). Asked, never decided: the row stays until somebody answers.
- An idea's outlined *Bought* (bag icon) stands before *Mark as given…* (docs/dev/02 §2.25.9).
  The row leaves at once, the toast offers *Undo*, and it reappears under *Ready to give · n*
  (the year-divider style) below the ideas, its tile the bag; there *Mark as given…* and a ghost
  *Not bought yet*. With only bought ones left the tab says so in one muted line.
- A bought row also offers an outlined *For someone else…* (*Für jemand anderen…*, D22), opening a
  sunken box like *Assign…*: *Who gets “Scarf” instead?*, the one-person field of *Who is giving
  it?* without *Us* (`GiftGiverField`), one muted line *It stays bought, in the same place, with
  the same giver.*, *Cancel* and the filled *Pass on*, disabled until someone is chosen.
- The Shared/Private radios gain *Everyone but Hilde* (eye-off icon) when Hilde is another
  member's own record (docs/dev/02 §2.25.10); such a row says *hidden from Hilde* with the eye-off
  icon in its subtle line, where *private* would stand.
- A giver (docs/dev/02 §2.25.12) reads under the title, `text-sm`, `--fg-muted`: *Sandra is
  giving it* (German *Sandra schenkt*), *We are giving it*, *taken* (*vergeben*) on an open gift;
  *from Sandra*, *from us* on a given one. Beside *Mark as given…* an outlined *Assign…*
  (*Vergeben…*; *Change giver* once one is set) opens a sunken box like *Mark as given…*: *Who is
  giving “Puzzle”?*, a person search (`GiftGiversField`, `PersonSearchSelect` with `multiple`)
  whose first list entries are *Us*, the person's links and the household, with *+ New person*
  below; each person chosen stays a chip with a × and the search stays open, so several can give
  it together, with one muted line *Given together…* once there are two. *Already with Sandra –
  this replaces it.* when the choice moves it, *For which occasion?*
  (`WhenPicker`), for its author on a member's gift *Keep it from Hilde* with its tick at the
  right, then a ghost *Free again* (once given to someone), *Cancel* and the filled *Assign*,
  disabled until someone is chosen. *+ Idea* has the same field as *Who is giving it?* under
  *Note or link*, *+ Given* as one quiet line *From us · Default* with *Change*, which opens the
  search (*From me* for the own person alone; §2.25.12). A given gift's row reads *from Julia and Andy*; on
  Julia's *Gives* tab a subtle line adds *together with Andy*. Designed in the owner-approved gifts study (§9–15); its
  sheet is built as this inline box.
- *Bought…* (*Besorgt…*, bag icon) on an idea the household hands over itself, a one-tap *Done*
  (*Erledigt*) on anyone else's (docs/dev/02 §2.25.9, D17). *Bought…* opens the same sunken box:
  *Bought “Puzzle” for Hilde*, *Where is it kept? (optional)* with the places already used as
  chips (the occasion chips' look, pressed in `--primary`) above a free field, one muted hint
  line, for the author on a member's gift *Keep it from Hilde* ticked at the right, then *Cancel*
  and the filled *Bought*. A bought row shows its place in the subtle line, led by the box icon;
  its way back reads *Not bought yet* or *Not done yet*. A gift taken from the stock adds *from
  the stock* (`--fg-subtle`) after its place, and its way back is the ghost *Back to the stock*
  with the box icon, a removal with *Undo* whose toast says the piece *goes back to the stock*
  (docs/dev/02 §2.25.17).
- By occasion (docs/dev/02 §2.25.13): once a gift has a giver or a day, the Ideas tab is a list of
  sections, each headed in the year-divider style by the occasion (`text-sm font-semibold`), how
  near it is (`text-xs`, `--fg-muted`) and, at the right, the tally *1 done · 2 assigned · 1 free*
  (`text-xs`, `--fg-muted`). The open rows first; the bought ones at the group's end at
  `opacity-70`. A free idea says *still free* in the giver line's place. A gift with no time
  stands under the person's next occasion, as on the gift list. *Without an occasion*
  comes last, without a tally; the *Later* fold stays below all groups. A passed group says
  *Christmas 2025 is over.* under its heading (`text-xs`, `--fg-muted`), followed by the link
  button *Record what was given…*.
- *Record given…* (docs/dev/02 §2.25.14, `GiftRecordSheet`): a bottom sheet on a phone and a
  centered dialog from `md`, with the same frame as *Who has it?*. Under the title and intro come
  the occasion chips (`aria-pressed`, the passed day in `--fg-subtle`) and *Another day…*, which
  opens a `DateField`. Then *Planned for this occasion* lists one row per gift, a whole-line
  `<label>` with the checkbox at the right. Then *Also given*, rows of *What?* and *From*
  (`GiftGiverField`), and *+ Row*. The footer holds *Cancel* and *Record n*, which is disabled
  at 0. A saved sheet closes and leaves a toast. A refused one stays open and shows the error
  inline.

#### To-dos card

- Rows in `orderOpenTodos`'s order (docs/dev/02 §2.26.2), each a native checkbox (`accent-primary`,
  20 px) beside the line, which is its `<label>` so the whole line is the tap target; then one
  subtle `text-xs` line: the day — overdue (*was due …*), today and the coming week in
  `font-medium text-fg`, never `--danger` (no nudges), later `text-fg-muted` — *noted by …* · *private*; the pencil and the remove cross on the right.
- A tick checks the box and strikes the line through at once (`text-fg-muted line-through`),
  without waiting for Stella; the row has no pencil or cross while it waits. A refusal unchecks
  it and says why at the card's top, not in the add form.
- Saved, the struck row stays in its place for as long as its *Done: …* toast stands, then
  leaves; the card counts it for its place, so ticking the last one leaves the card at the top
  until the toast goes (`JustDoneTodos`). *Undo* shows the row open again at once, before the
  page is read again.
- A tick kept on the device keeps the struck line with *not sent yet* and, in place of pencil
  and cross, a ghost *Undo* (named *Undo tick: …*) while the tick is waiting or refused;
  it drops the tick from the device.
- The add form opens at the card's top: *To-do for Hilde*, *What?*, a quiet *By when?* link
  with the calendar icon that turns into the date field and *No day*; Shared/Private radios,
  *Save*. The pencil rewrites the row in place with the same fields; only the author is
  offered Shared/Private.
- Arriving with `?todo=new` (the palette's *To-do for …*) opens the form, on a navigation only,
  as `?gift=idea` does.
- The card stands after Outings whether or not anything is open (see *Layout*).

#### Outings card

The card of docs/dev/02 §2.27, right after Gifts; no jump-bar link.

- Two tabs, *Ideas* (counting the open ideas not yet booked) and *Done*. *Ideas* lists open and
  booked ideas in `splitPlans`'s order; those more than 90 days ahead fold under the quiet
  *Later · n* toggle, as on the Gifts card. *Done* lists done ones, newest first.
- A row: the title as the checkbox's `<label>`, the *when* chip (`WhenChip`, the gift idea's),
  the note, then one subtle `text-xs` line — *booked* (or *booked by …*) with the done icon,
  *noted by …*, the link, *hidden from …*, *private*. Under it a secondary *Booked* button, or a
  quiet *Not booked* on a booked one; the pencil and the remove cross; the checkbox at the right
  end. A done row shows *done <day>* and a *Not done* text button instead of pencil and box.
- Booking and ticking toast *Booked: …* / *Done: …* with *Undo*; kept on the device they show
  *not sent yet*, and *Undo* drops them from the device.
- The *Done* toast also offers *Write a moment* before *Undo*: it opens the story's composer
  with the title, the person and the done day; a private idea, or one hidden from the person,
  starts the moment private. Kept on the device, the toast says the moment waits for Stella.
- A done row links *The moment* once one tells of it, else offers *Write a moment*; *Note again*
  notes it anew for some time (title, note, link, person, visibility) and toasts *Noted again*.
- A done idea shows in the person's story as *Outing* with the explore icon, linking the card
  and its moment; it is removed on the card only.
- The form: *Outing with Mia*, *What do you want to do?*, the *when* picker (*Some time*,
  a day with *Saturday · Christmas · Birthday*, a month, an age), a *Note or link* disclosure,
  and the three-way visibility *Everyone · Everyone but Mia · Only me* — the middle one only
  when the person is another member's own record. Only the author is offered visibility.
- Empty, it is one line (*No idea yet.*, *+ Idea*) with the help sentence beneath, which tells
  an outing from a to-do.
- The header's ⋯ menu holds *All outings*, to `/plans` (§5.5.18). Arriving with `?plan=new` —
  the palette's *Outing with …* — opens the form, on a navigation only.

#### Notes, Photos, Mentioned in

- **Notes** are pinned-first. Someone else's note names its author after the title
  (*· Nina*, `text-fg-subtle`). The header ends that same subtle chain with when it was
  written — *vor 3 Tagen*, worded by `createdLabel` — pinned and unpinned alike, in the
  viewer's own time zone. Tapping it opens a small bubble (`shadow-pop`, dismissed like a
  menu — outside tap, Escape) with the exact day (`createdOnLabel`), above the date rather than
  over the note's own text — below only for a note with no room above it. Its button already
  carries that day as its accessible name, so a screen reader needs no tap to learn it. Its header ends
  with the private mark and the icon-only *Remove* (`RemoveButton`, kind `note`), shown to the
  author and to an admin on a shared note (`canRemoveAuthored`, docs/dev/03 §3.7). Always visible,
  not on hover: a phone has none.
  Before *Remove*, the author alone has a ghost icon *Edit* (pencil, `canEditAuthored`): the
  note glides into its editor in place (`Swap`) — an optional title and the body with the
  @-picker, narrowed by the note's audience; visibility and pin stay out — and *Save* closes it
  with *Saved*. One note is open at a time. Online only. Removing follows the undo window of docs/dev/02 §2.23.
- A gallery photo's *Remove* in the lightbox is a `RemoveButton` (kind `photo`), last in the row,
  shown to its author and to an admin on a shared photo (`canRemoveAuthored`); the photo leaves
  the grid and the lightbox closes while *Undo* is on offer, and the toast names the picture
  when the person wears it. Caption and scope stay the author's.
- **Photos** (docs/dev/02 §2.14, §2.24.3) is the page's third priority, after the person and their
  people. Its header holds the title, a segmented control — *All · Stella 5 · Immich 1,764*,
  the Immich segment only for a linked person once Immich has answered — then *+ Add* and the
  *Photo library ▾* menu. The control is ARIA tabs: the arrow keys move between segments.
- Every view is a **grid of square tiles**, three columns on a phone and seven from `sm`; no
  row scrolls sideways. *All* is a glance: one row of seven on a wide card, two rows of three on
  a phone, the last tile *All 1,769 photos* once there are more than fit; that tile opens *All*
  out in place, and *Show more* under it adds Immich's next twelve. *All* mixes the gallery
  and the latest Immich photos (`mixPhotos`, `#lib/people/photo-card.ts`): favourites first,
  then newest first by when each was taken; an Immich tile wears a small *Immich* badge there.
  *Stella* is the whole gallery; *Immich* the loaded Immich photos, growing downward by twelve
  with *Show more*.
- A tile carries its day along its foot, a lock badge, top right, on a private photo and a star
  badge, top left, on a favourite.
- The Immich part loads after the page: until it answers, *All* and *Immich* hold placeholder
  tiles of the size they will fill. When Immich is down, the person is unlinked or the key may
  not read photos, the grid shows the gallery and the line under it says why. Offline nothing
  from Immich is shown.
- On the *Immich* tab a linked person with someone to be seen with gets a second row of chips —
  *Julia · You and Julia · Julia and Bert* (docs/dev/02 §2.24.8) — choosing whose Immich photos the
  tab shows. A relationship row's *Together* switches the card to that tab and pair.
- A photo opens into **one lightbox** for both sources: a solid card over a blurred, dimmed
  backdrop that closes on click. Its top line says where the photo lives (*Stella* or
  *Immich*), the caption, the day, and *3 of 12* between the previous and next buttons; the arrow
  keys walk too, wrapping at either end, through the list the tile was opened from. The actions
  sit in one row beneath the picture, *Use as photo* first and primary. A gallery photo adds the
  pin, its caption, scope and removal — the destructive action last, in the danger style; an
  Immich photo adds *Open in Immich*.
- When the person's circles hold photos, tapping the portrait opens a chooser rather than the
  file picker: *Choose a picture…* and a grid of the group photos, each captioned with its
  circle.
- The Photos card then ends with an *On group photos* row: a wrapping grid of 4:3 tiles —
  two columns on a phone, four from `sm`, five from `lg` — with the circle's name and the date,
  each a link to the circle.
- A photo that was a cut says *From Class 1B* under the picture in its lightbox.
- An unlinked person with a likely Immich match (docs/dev/02 §2.24.7) gets **one quiet suggestion
  row** as the card's last thing (`Section`'s `footer`), set off by a hairline: the round Immich
  face (40 px), *Is this Lena?* in the body colour and *Immich has “Lena Brunner” with 1,764
  photos.* muted, then **Link** (primary, small), **Choose another** and **Ignore** (ghost). The
  three buttons are one group that wraps under the sentence on a phone, never off the card.
  Nothing is reserved for it: it is asked for after the page and appears inside the card already
  drawn, below everything else in it, so nothing above it — not the card's own header — moves
  when it arrives. *Ignore* takes it away at once, with *Undo*; *Link* turns the card into the
  linked one in place.
- **Mentioned in** (docs/dev/02 §2.20.1) is one flat list of the notes and journal entries
  *elsewhere* that name this person, newest first. Each row is a single link: the source icon,
  *in <person>’s journal · by <author>*, the day on the right, and a one-line preview
  underneath. Nothing in it is editable. It is read after the page: the page is up before the
  card is, which then appears (or, empty, never does).

#### Empty cards

- `cardShape` (`#lib/people/empty-cards.ts`) decides each card's shape at zero.
- An empty **Photos**, **Notes**, **Gifts**, **Outings** or **To-dos** is **one line** (`Section`'s `empty`): the title,
  one short sentence cut off rather than wrapped (*No photos yet.*, *Nothing noted yet.*,
  *No gift ideas yet.*, *No idea yet.*, *Nothing open.*), and the card's actions — *+ Add* and, on Photos, the Immich menu; on
  Gifts *+ Idea* and the ⋯ menu, which then holds *+ Given* too; on Outings *+ Idea* and a help
  sentence beneath — with no count and no body.
- Pressing *+ Add* grows it into the card with its form open; *Cancel* shrinks it back, and
  the button pressed is the one that closes it.
- Photos counts as empty only with no photo, none kept on the device, no group photo and no
  Immich line. **The Immich suggestion is not content**: an empty Photos card with a likely
  match stays one line, and the suggestion row hangs under that line inside the same card. It
  arrives after the page, and a line turning into a full card then would move its own header
  under the reader's eyes; *No photos yet.* also stays true until they are linked. Once *Link*
  is pressed there are photos, and the card grows as for any photo.
- An empty **Activity** keeps its card and a dashed box with one sentence (*Nothing written
  down yet — calls, visits and moments land here.*): *Log contact* is in its header already.
- An empty **Mentioned in** is **not on the page**. People keeps its card, whose empty state
  is where linking starts.

### Why

The cards replaced tabs because tabs hid the two things a page is most often opened for behind
a click.

The facts are the only reading surface, and each fact edits where it is read — the way the job
always did. Empty facts wait behind one button that names them instead of standing as
blank labels; once asked for they come as slots in their real places. A slot emptied mid-visit
stays rather than vanishing under the tap.

The identity card follows its own width because the viewport lied about the room: at the `md`
breakpoint the sidebar appears too, and on an upright tablet the wide layout left the name a
column so narrow it stood one letter a line and the facts broke inside words. The first thing
the page shows has to read on every device it is opened on.

A moment, a gift idea and a to-do are what people come to a person's page to add, and the last
two sat on cards far down it. *Write* stays the one primary and all three keep the reader on the
page. *Log contact* is rare, so it is a ghost button on the card it belongs to and
an entry in the ⋯. Archiving, "this is me", merging and deleting are quiet, rare and about the
record rather than the person, so they live in the ⋯ and say their consequence in a confirm step
rather than as prose on the page. *Keep them* takes the cursor so a second Enter never deletes
anybody. Only one person can wear *You*, which is what makes it readable at a glance rather than
a second lock icon. Merging always keeps the page you are on, so the household answers one
question instead of choosing which of two records wins. Deleting is not a `RemoveButton`: that
pattern promises Undo, and after a deletion there is nothing to put back.

The jump bar shows only once it sticks because at rest nothing should stand between the identity
card and People. It appears exactly where a jump to People leaves the page, so a tapped bar never
vanishes. Hidden, it is `inert` because it is out of sight. *Mentioned in* is the page's quiet
foot, and a fifth link does not fit a phone; at zero it is not there at all.

In the folded People card worked-out relatives wait behind *Show more* so an inference never
pushes something the household typed below the fold, and worked-out tiles look quieter so an
inference never passes for something the household typed. A suggestion is a sentence with a
button, never a checkbox list that could be swept in with one click. The card asks *How are we connected?* but does not
answer it: it holds two hops, and the answer usually runs further.

The map is a preview because a card-sized canvas at rest was too small to read and panned by
accident while scrolling, and as a 20 rem column beside the list it told the reader *that*
somebody had ten links while squeezing the list that names them. The phone's ring once went
without names, and for somebody with two or three people it was then the largest thing on the
card saying nothing the list did not; a slightly taller ring with first names tells who is
where at a glance, and folding the rest into *+N* keeps the names legible. On a phone the enlarged map leaves page in view because the canvas takes a
vertical swipe as a pan; the strip below is always there to scroll by. Enlarging is animated so
it reads as the preview growing rather than a jump; the live map waits for the height because
built mid-glide it costs a phone the glide's frames, and a canvas framed once never visibly
resizes. Enlarging is the reader's choice, so the canvas never pans by accident and never holds
the photos a screen away.

The photo lightbox puts the destructive action last so it is never the button next to the one
you meant. Photos are the third thing a page is opened for, so the card shows one row of them
rather than everything, and the tile that ends it says how many more there are. Gallery and
Immich photos share one grid and one lightbox because the reader is looking for a picture of
the person, not for a source; the source is a badge and a tab for when it matters. The chips
for photos together are a second row rather than more segments because whose photos is a
question about Immich alone, and five segments do not fit a phone's card. *Mentioned in* is a list of whole-row links because the only thing to do with a
passive item is go to where it is written; nothing there is editable, so there is no button to
mistake for one.

Most people in a household are reference records, and a page of boxes that each say "nothing"
teaches the reader to stop looking — the rule *Coming up* follows. So an empty card shrinks to
the line that still holds its *+ Add*. An empty *Mentioned in* goes entirely because it is
passive: there is nothing to add there.

The last-name chip saves at once rather than holding its name for the undo window, as the bulk
paths do: on the profile the name under the reader's eyes is the thing the tap is about, and a
chip that only vanished for eight seconds while the name stayed the same read as a tap that had
not taken. The activity indicator covers the wait, the new name is the answer, and *Undo* stays
one tap away in the toast.

Tapping *Birthday* on a gift low on the page once threw the page far down, on a phone into the
blank space below the cards (owner report, December 2026). The chip's hidden radio had no
positioned ancestor, so it was placed against the page; with a scroll container in between,
Chromium put it far below its chip, and the tap focused it there. Every visually hidden control
inside a label now sits against that label (docs/dev/05 §5.9), so a chip anywhere in the app scrolls
nowhere when pressed.
