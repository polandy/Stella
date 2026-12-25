## 5.5.5 Graph

### Intent

The household as a map: find a person, see who they are connected to and how, and trace the
chain between two people. The same explorer runs full screen here and inside a person's People
card (§5.5.2); its styling is §5.8.

### Rules

- Above the map a bar, shown at every width, starts with the strip of People's three views,
  *Family map* chosen (§5.4); the way back and the hint follow it, the hint only from `sm`. On a phone the bar's padding is tighter,
  which limits the height it takes from the map.
- A full-screen canvas under one slim toolbar row: search-to-focus, a **Filter** menu, an
  **Arrange** menu and the connection path (§5.8), plus a **peek panel** with the selected
  person's avatar, name and two actions.
- The Filter menu **is the legend**: each line kind is an item drawn in its own line style
  (solid per category, dashed for circles, dotted for kinship) in its token. There is no
  second legend box. While Family is on, a small key under the chips shows the four **parent
  kinds** by stroke: solid biological, double adoptive, dash-dot foster, short-dash step.
- Below the kinds sit the switches that change how the map is read rather than what it holds:
  **Labels** (names every line at once), **All kinship lines** (while the Kinship kind is on),
  **Former links** (on by default; its row starts with the former line's dashed stroke), the
  grouping by role and, in the tree with a parent missing, **Show gaps**.
- On a screen under 640 px the map starts at *Spacious* density (a portrait column fits more
  height than width), until the reader chooses; a stored choice always wins. Every person
  without a photo, the centre included, wears their initials in the disc; a name breaks onto at
  most two lines (`name-lines.ts`) instead of being cut; in the tree the second line is the role instead. A line's name is upright on a
  near-opaque backing and shows only for the hovered line or the selected person's lines.
- Hit areas (§5.9): inline @-mentions and #tags, like the to-do tick and a moment's edit and
  delete, answer a 44 px square on a touch screen (`tap-target`, or the same `::after` on the
  chip); the drawn size stays.
- A link marked former is a thinner, longer-dashed line in a muted shade of its category, and
  its name ends in *· former*; selected or hovered it stays thinner than a current line. With
  *Former links* off it leaves the map and the Filter pill stands out as narrowed, its name
  ending in *former links hidden*.
- A widowed partnership (§2.4) is drawn like a current one, *Former links* off or on; its name
  ends in *· widowed* and so does the role under the name (*Husband · widowed*). A deceased
  person's name is followed by a † on the map, the tree, the peek panel and the preview on the
  person's page; the keyboard cursor and the phone tree say *(deceased)* instead. The exported
  tree writes no † after names; its years line stays as it was.
- **Tree** draws the family as a paper family tree (§5.8): partner bars, one drop per couple to
  a bar just over their children — a former couple stays side by side on a dashed bar, the drop
  leaving from its middle, and the role under the name says *Wife · former*; children entered
  under one of the two alone stand on that parent's outer side, their bar leaving from the
  parent's outer edge — right angles throughout, each person's role towards the centre
  under their name instead of names on the lines — Labels starts off in the tree and its switch
  turns the names on there as anywhere, each on its child's own drop — the centre softly
  lit, and everyone outside the family on a shelf beneath, set off by a thin rule and a quiet
  *Outside the family* heading, in smaller discs,
  each with a caption: a friend of the centre's their role, anybody else whom on the map they
  hang off (*Friend of Sandra +1*), a circle its people on the map (*Lena, Noah +2*).
  Each family stands as one block — siblings together, a person's father's family left, their
  mother's right — so no couple's bar crosses another's. Two parents of the same children stand
  side by side even with no partnership entered, each dropping into one bar over the
  children. A child with several parent pairs (birth, adoptive, foster, step) hangs from each:
  every pair its own bar, lane and docking point on top of the child, the family the child
  lives with nearest, the birth parents beside it, an ended foster family farthest out; a
  crossing nothing avoids is drawn as a bridge, a gap in the bar. And somebody who married in stands at the edge
  of their partner's siblings, never amid them. A filter only takes lines away: everybody
  shown keeps their place. Only the tree's own lines are drawn:
  a grandparent, cousin or sibling line the bars already draw is left off. A cousin or in-law
  with nobody on the tree to hang from (a cousin entered without the aunt or uncle between)
  stands at the end of their row, a family's gap apart, on the side of the parent they are
  related through when Stella knows it, else on the right; their line is never drawn over the
  row like a siblings' bar but dotted, and only around a selection. Friends,
  colleagues and circles show their lines only around a person the reader taps or finds — not
  around the opening centre, nor the person just expanded once the tree is laid out again. An
  only child hangs straight under their parents. The map is never framed so far out that the
  names vanish: a tree that fits only with tiny names is framed on the centre's core family
  (parents, grandparents, siblings, partners, children) at a readable size, centred on the
  centre person, the rest and the shelf below reached by panning; a pill at the edge counts who
  stands off screen that way (*4 more →*) and a tap on it pans there. A tree that fits readably
  is shown whole. An expand
  in the tree lays the whole tree out again; everybody glides to their new place.
- Dragging a person in the tree moves them sideways in their row only, their lines hidden on the
  way; let go, they snap into the row with their partner beside them and the tree glides into
  its new order (at once under reduced motion). The order is kept on this device for the tree
  around that person; on the shelf a drag glides back.
- In the tree around a person, a reader who may add a relationship sees a small dashed **plus**
  where a parent is missing up the centre's own line (centre, parents, grandparents): just over
  the person missing a parent, on a short dashed line, taking no room in the tree. It shows
  while that person is selected (the centre the map opens with included), or for everybody at
  once with **Show gaps** in the Filter menu (offered while there is a gap, kept on this device).
  It is no person — no filter, badge or path counts it — but while it shows the keyboard walk
  steps onto it (the arrow up from the person) and reads it as a button (*Add a parent of Lena*,
  *Add Lena's other parent*); tapping it or Enter opens the person's page with *Add
  relationship* open on *Child of*, leaving full screen first. Over such loose cousins with no
  parent on record a worded dashed pill **+ Aunt/uncle?** stands for the missing aunt or uncle,
  on the same terms (one of them selected, or *Show gaps*), and opens the first cousin's page.
- In the tree, **Export** (before Full screen in the toolbar) opens a dialog: on the left a
  preview of the sheet as it comes out — the page with its margins for a print, the picture
  alone for a PNG, white whatever the theme — and on the right the title, *Picture (PNG)* or
  *PDF / Print*, the paper (*A4* or *A3*, landscape) with a hint at the printed name size, the
  *Years of birth and death* switch and, only when someone on the map is private, the private
  switch; Cancel and *Download PNG* / *Print…* at the foot. On a phone the dialog is a bottom
  sheet, the preview capped at 40% of the screen's height so the choices stay in sight.
- On a phone (below `sm`, tuned for a Pixel 9 Pro at 412 px) the toolbar is one row: the
  search field takes whatever the rest leave, and Filter, Arrange and the connection path are
  round icon buttons (their accessible names still read *Filter: …*, *Arrange: …*,
  *Connection path*); a narrowed filter shows a dot. Export (in the tree), Shrink (on a person's
  page) and Full screen become the same round pills; wider screens keep them ghost buttons.
- Below `lg` (1024 px: a phone, a tablet) the peek panel is a one-row strip along the bottom,
  on the full map and a person's map alike: avatar and name side by side,
  then Expand and Profile (on a phone a word each, the full words their accessible names) and close. A
  circle's roles and *the map ends here* go under the row; the general tip and *everything is
  already shown* are left out. Tapping a selected person again still expands them. The toolbar
  stays within reach while somebody is selected.
- An open Filter or Arrange menu moves sideways as far as it must to stay on the map, 12 px
  clear of its edge.
- A **Full screen** button at the end of the toolbar row hands the whole frame — canvas,
  toolbar and peek panel — to full screen, on the graph route and on a person's map alike.
- On a person's page the phone map preview opens straight into full screen
  (`startFullscreen`), and leaving it hands the place back to the preview (`onFullscreenExit`).
  The map enlarged inside the card keeps the button, with *Shrink map* (`onShrink`) just left
  of it; leaving full screen from there returns to the enlarged map.
- Entering or leaving full screen frames the map afresh for its new size, unless the reader
  has panned or zoomed since the map last framed itself — then their view stays (§5.8).
- Both icon buttons carry their name as a tooltip.
- With a mouse, and on every touch device except iPadOS/iOS Safari (Android, a touch laptop),
  full screen is the browser's own Fullscreen API; Esc leaves it too.
- On iPadOS/iOS Safari full screen is an app-level overlay; the button leaves it, and so does
  Esc from an attached keyboard once nothing inside (a selection, an open menu) took it first.
  It is a fixed region, not a modal dialog: the page behind stays reachable, so nothing
  claims it is not.
- Where neither is available the button is absent.

**The phone's family tree.** A phone cannot read the names on the whole network, so below
`md` (768 px) the map opens on the closest family instead, as a small fixed tree (`phone-tree.ts`,
drawn by `PhoneFamilyTree.svelte`): 320 units wide with every name at 15, never wider on screen
than 26 rem.

When the explorer shows instead (`phone-view.ts`): from 768 px, with `full=1` in the address,
with a `path`, or with a circle as the centre. With nobody to centre on, the empty state.
The server knows no width, so for an address that shows the tree on a phone it renders both and
CSS shows one; the browser then keeps only that one, and neither width flashes the other's view.

The screen is one scrolling column:

- A card *Around Lena* (*Around you* for your own person) with a chip *Centre: Lena* that opens
  the person search; a pick redraws the tree around that person (`?center=…`).
- In it the tree. A parent line is solid in the family token and runs at right angles from
  under the parent's texts to the child; a partner line is dashed in the romantic token; a
  former one is at half opacity, and a widowed one is drawn as a current one. A person is a 44-unit disc with their photo, or their initials
  where there is none or it fails to load, the centre ringed in the primary token, then the name
  and the role. A tap anywhere on a person opens their page; its accessible name is the full
  name and the role. A deceased person is faded to 70% and their name ends in a †, for which
  a long name is cut two characters earlier.
  To a screen reader the tree is a group named *Family tree around Lena*, not an image, so the
  people in it stay links.
- A role too long for its place breaks at a hyphen or before *· former* or *· widowed*, and a single long word
  is squeezed to fit.
- Under the tree one line says how to read it. A centre with no family in the tree has *No
  family is on record for Lena yet.* and *Add a relationship*, which leads to their People card.
- A card *Outside the family* with the count, one row per person with avatar, full name and
  role, not capped; left out when nobody is.
- *Open the full map* (`?center=…&full=1`). The bar above the full map then offers *Family
  tree* back, below `md` only.

The tree's rules:

- Three rows. The centre's own row holds their partners and spouses, current ones before late
  ones and late ones before former ones, and their siblings and half-siblings: siblings stand left of the centre, partners right.
  Above are the centre's parents, then the parents of the first current or else late partner (never those of a
  former or a second one); below are the centre's children. Grandparents and everybody else are
  not in the tree.
- A partner is a `partner` or `spouse` tie, former only when every such tie between the two is
  former. An `ex_spouse` or `ex` tie, also an imported one stored as current, is a former
  spouse or partner tie.
- Parents and children come from the entered parent lines alone. Siblings are the other children
  of those parents and whoever is tied or worked out as a sibling or half-sibling. A step or
  foster parent line makes no sibling: step and foster siblings are listed outside.
- Each person stands once. Who would fit two places takes the first of: parent, child, partner,
  sibling, parent of the partner.
- A row of more than four people goes on over further lines, each centred. On the own row the
  first line keeps the centre and the first current partner, then takes the siblings nearest the
  centre, then further partners. An empty row takes no height.
- The people of a line are centred, one slot of 80 px apart, so no two overlap and none leaves
  the box.
- A line runs from each parent in the tree to each of their children in it, only where the
  parent tie is entered; one joins the centre and each partner, and two parents of the same
  person in the tree where a romantic tie of any type between them is entered. A line is marked
  former when every tie behind it is, and no line is drawn twice.
- A person's role is their tie to the centre, a family tie before a romantic one before any
  other, a current or widowed one before a former one. Between equals the order is parent, child, spouse,
  partner, sibling, half-sibling, friend, colleague, then by the role's name, so the order the
  ties were read in never shows, and an aunt or grandparent who adopted or fosters the centre is
  named as the parent. Somebody with no tie of their own to the centre has no role.
- Everybody else with a role towards the centre or an entered tie to it, and every step or
  foster sibling, is listed outside the tree, by name; circles are not listed.
- Within a group people stand by name, and those with a birth year on record take their places
  among themselves by it, so the same household always draws the same tree. A name over nine
  characters is cut to nine, the ellipsis included; the full name is kept.

### Why

The names on the whole network came out about 5 px high on a phone and could not be read; a
tree of the closest family fits a narrow screen at full size. The explorer stays one tap away
for everything the tree leaves out. A path and a circle are questions the tree cannot answer,
so they go to the explorer directly.

A legend that *is* the filter can never disagree with the lines it toggles, and there is no
second box to keep in sync. Former links are a switch rather than a seventh chip because a
former link already has a kind and a category; the switch cuts across them. They are shown by
default because an ex-partner is still part of how a family hangs together. On a phone both menu pills stand at the right, so a menu opening
from there would run off the screen unless it moves. The peek panel has no room beside the map
on a phone, hence the bottom strip — kept to one row, because a second toolbar row and a tall card
together left a 412 px phone a map the size of a stamp. A tablet takes
the strip too: at 820 px a full-height panel covered the right half of the map, so the person
just tapped was often underneath it, while a strip leaves the whole width to the map. A phone frames
a whole family far below full zoom, so the names around the selected person grow with it; the
faded rest stays small, or the grown names would cover the people.

Co-parents stand together whether or not the household entered their partnership, because
their children are what the tree is about; apart, another family's drop ran between them.
Their children hang from one bar, and a former couple's from one drop out of the middle of
the dashed bar, because two bars over the same children, a lane apart, read as two families;
the dash and the role already say the two are apart.
A child's parent pairs get bars of their own rather than one shared bar because a step-
or foster parent on the biological parents' bar reads as a third birth parent; the stroke,
not the colour, tells the kinds apart, so the family colour still says "family" and the
kind holds without colour. The family the child lives with stands nearest because it is the
one the reader looks for first. A bar runs just above its children
rather than halfway down the gap, so it is plainly theirs and not the row's above.
A wide tree is framed on the core family rather than whole because one long cousin row on a
portrait tablet shrank everybody to dots in an empty canvas: names that are drawn but a few
pixels high are not read. The edge pill says the rest is there, so nobody seems missing.
A filter leaves the arrangement as it was because the reader narrows the lines to read them,
not to get a different tree; rebuilt, a couple lost its partner line and stood apart.

A dragged person snaps into their row rather than standing where dropped because the tree's
right-angled lines are only right at the places the tree worked out; a free drop tore them into
zigzags. Snapping keeps the reader's say over who stands beside whom, and remembering it per
centre person keeps a drag from rearranging every other tree on the device.

The slots for missing parents keep to the centre's own line because that is the question a tree
around one person asks, and three generations cap a large family at seven plus signs. They are
left out of the model so nothing that counts people — filters, "+N", the path — has to learn to
skip them; and a slot a reader may not use would be a button that only refuses.

Loose cousins stand at the row end rather than amid it because a line along the row between
two people reads as a siblings' bar: drawn over a whole family, it said a cousin was the
siblings' sister. Their role under the name already says *Cousin*, so the line can wait for a
tap; the worded plus names the real gap, the aunt or uncle nobody entered.

Children entered under one parent of a couple stand on that parent's outer side because their
bar dropped from under the parent, right beside the couple's own drop: two bars ran along one
stretch under the couple, and nobody could tell whose children were whose. The tree does not
guess the missing parent: the child may be a half-sibling.

The export draws the tree again on a core of its own rather than photographing the screen, so
the reader's map neither moves nor turns light, and a private person left out leaves no gap. A
print is one page because a tree split across pages has to be taped back together; A3 is the
answer when A4 makes the names too small. The preview's title is typed over a blank header at
the picture's own measures, so a keystroke never draws the tree again.

Esc leaving the native full screen is fine: nobody presses Esc mid-drag. iPadOS/iOS Safari reads
a downward drag on a Fullscreen-API element as "swipe to dismiss" — the gesture that closes a
full-screen video — and panning the canvas is exactly that drag, so those devices never hand the
frame to the browser.

A map framed for a 24 rem card is framed far too small for a whole screen, and the other way
round it spills out of the card; reframing fixes that. A reader who has already moved the view
was looking at something, and taking it away from under them is worse than a map off centre.
