## 5.5.21 Gift stock

### Intent

A member who bought presents ahead — in the shop, or in front of the cupboard — notes them in a
few taps, and later sees what is still free and where it is kept (docs/dev/02 §2.25.17).
Mockups: `docs/dev/mockups/gift-stock/stock-list.html`, `stock-add.html`.

### Rules

- **`/gifts/stock`** heads with *Gift stock* and *4 with something free* beside it, one line on
  what the page is, and on a desktop the primary *Add to stock* at the heading's right.
- Under the intro the gift list's pill `Tabs` (`GiftListTabs`): *By person · By occasion ·
  Stock*, the last with the number of items with something free. Here every tab is a link
  (`Tabs` `href`): the views open `/gifts?view=…`, which also keeps the choice
  (`listViewPreference`); on `/gifts` the views stay buttons and *Stock* links here.
- With two places or more, a chip row *All places · Attic · Office cupboard* (`aria-pressed`)
  filters the cards; with one place or none it is not shown.
- One card per item (`bg-card`, `shadow-card`), newest first: the box icon tile, the title and
  the *Private* mark on one's own private item, the free count as a chip (`bg-success-soft`
  while something is free, `bg-bg-sunken` at none) and *3 bought*, then the place, the ages
  (*6+*, *3–5*, *up to 12*), the value, *bought 2 Dec at the toy shop*, the note and the link.
  The pencil opens the form on the item, the cross removes it with *Undo* (`RemoveButton`).
- Used-up items fold under *Given away · n* (a `details`), dimmed.
- Items kept on the device without a connection stand above the cards as *waiting* rows
  (`KeptItem`), as on other lists; the outbox panel lists them too (*· into the gift stock*).
- **The form** is one `dialog` (`StockSheet`) — a bottom sheet on a phone, centred on a desktop:
  *What?*, a stepper *How many?* (−, the number, +; 1–99), *Where is it kept?* as chips of the
  places in use plus *Somewhere else…* for a new one, then *More* unfolding *Bought on* (today on
  a new item), *Bought at*, *Value* per piece, the ages, *Note* and *Link*. At the foot the
  author's *Only you see it* box, or *Shared with the household* for anyone else; *Add 3 to
  stock* (the count in the button) or *Save*. A refusal stands in the form with its reason.
- On a phone a FAB *+ Stock* sits above the bottom bar (`md:hidden`); `/gifts/stock?add` (the
  palette's *Add to stock*) opens the form at once.
- Empty: `EmptyState` with the box icon, *Nothing in the stock yet.*, the hint and *Add to
  stock*.

### Why

The stock is visited a few times a year, so it stays out of the navigation and joins the gift
list as a tab, where a member already thinks about presents. Adding is built for one thumb in a
shop: only the title is needed, the count is a stepper, places are chips, and the rest folds
away. The free count is the one number the page is for, so it is the coloured chip.
