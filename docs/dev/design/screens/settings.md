## 5.5.7 Settings

### Intent

The rare things: who you are in the household, your account, importing people, the household's
relationship types, API tokens, and which version is running. Settings is meant to grow to
account (incl. sign out), appearance (theme, accent, reduced motion), household (members,
invitations, relationship types, tags), data (export, import, backup) and auth; the rules below
are what it holds today. The household-wide checks are their own page (§5.5.8).

### Rules

#### The landing page

- The **Data** section's admin cards include *Tidy the photo files* (docs/dev/07 §7.9.1): one
  click, no confirm step, because it only deletes files no entry points to and refuses when no
  entry names any photo. The answer appears beneath it: how many files went, how many entries
  have no file (their keys listed) and, when held back, why nothing was deleted.
- A **Data** section, a **You** section (docs/dev/02 §2.1.3) and an **Account** section (sign out
  only so far), ending with the **About** card.
- A **Privacy** section after *You* (docs/dev/02 §2.10.1): the switch *Blur my private entries*
  with its hint, saved as it is flipped and confirmed in a toast. While it is on, *Device
  unlock* below it in one of three states: **set up** — a green *Set up* mark, *Set up here
  since …*, and a ghost *Forget on this device…* that opens a sunken confirm step in place
  (what stays private, that the passkey stays in the password manager, that other devices keep
  theirs; *Forget* in danger, *Keep it* focused, Escape keeps); **not set up** — a line on
  what it does and *Set up device unlock*; **not possible here** — one line saying a tap shows
  an entry instead.
- A **Household** section after *You* holds the *Members* link card (docs/dev/02 §2.1) and, for an
  admin, *Relationship types* (§2.4) — the household's vocabulary, not a data tool. The intro
  above names only what is there; it promises nothing to come.
- *You* is a labelled person search select; it marks the same person as the identity card's
  *This is me* (§5.5.2).
- Settings links to *Calendar* under *Calendar*, before *API tokens* under *API*.
- An **Assistant** section after *Immich*, only when one is configured (docs/dev/02 §2.28.7):
  one card with the `sparkle` icon and a two-column list — address, model and API key in mono,
  the key masked to `ab••••yz`, *none* without one; temperature and reasoning effort, *the
  provider's default* when left out — and a subtle last line that it is set in the server's
  configuration. Read only, no button: the configuration is declarative. Under it the link card
  *Form of the description* (`write`) opens that page.
- **About** shows the running version as the card's own line. When the release check is on, one
  line under it names the newest published release: a small `New` pill in soft primary, the
  version, and *Release notes* as an ordinary link, laid out to wrap on a narrow screen. Nothing
  to dismiss and nothing to act on in the app (docs/dev/02 §2.17.1).
- Under that card, the link card *What's new?* (`whatsNew`, a megaphone) opens the full list.

#### Form of the description

- `/settings/description-form` (docs/dev/02 §2.28.17), only with an assistant; a phone goes back
  through the top bar's *Settings* step.
- The title and one line on what the form does, then four cards. Every size is fixed, so no
  text or note moves anything.
- **Your form**: a 232 px textarea, not resizable; one 20 px line with the count, then *This is
  the default.*, *Not saved yet.*, *The form is saved.* or *The form is empty.*; at the right
  *Back to the default* (fills the field, stores nothing) and *Save* (disabled while nothing
  changed or the field is empty). A member reads the field, sees no button and *Only an admin
  changes the form.*
- **What the model is always told as well**: the five fixed rules and how the answer is checked.
- **Where the text goes**: model and address, wrapping; the stand-in says the text stays.
- **Try it out** (admin): a 101 px example field, a 48 px row with the note (three small lines
  at most) and *Try it*, and a 132 px result box that scrolls inside. A failure is said in the
  note, in `--danger`, and the box keeps its placeholder.
- Below 360 px nothing is cut off: the count line takes two lines, *Back to the default* and
  *Save* take a row each, and the note stands above *Try it*.

#### What's new

- One card per release with news (docs/dev/09 §9.5), newest first, headed *Stella* and the version;
  the running one carries a *This version* pill in soft primary.
- A point is a `--primary` dot, its title in medium weight, the sentence and the place in
  `--fg-muted`. No dates, no icons, no links.
- Without any news, an empty state says that an update will fill the list.

#### Members

- One card lists the current members, the viewer first: avatar, name with a *You* and an
  *Admin* pill, email, and how they sign in in a small line.
- For an admin, every other row ends in a ghost *Remove…* whose accessible name carries the
  name. It opens the sunken confirm step under the row (the person page's, not a modal): a
  heading, one line per consequence with its icon, the last-admin warning in `--danger`, and
  **Remove Nina** (danger) beside **Keep Nina** (ghost, focused). Escape keeps.
- A removal answers with a toast and no Undo; the row moves to *Former members*, a second card
  of muted rows with *Removed on* and the day.
- For an admin, each former row ends in a ghost *Restore…* (the `addPerson` icon), its
  accessible name carrying the name. It opens the same sunken confirm step: how they sign in
  again, that devices stay signed out, what of theirs comes back, and **Restore Nina**
  (primary) beside **Cancel** (ghost, focused). Escape cancels. A restore answers with a toast
  and the row moves back to the main card.
- For an admin, an *Invite someone* card sits below the members (only while local sign-in is on):
  a line of what the link does, a primary *Create invitation link*, then the link in a
  read-only field (selected on focus) with *Copy link* and the expiry day, shown once. Below,
  *Open invitations* lists each link's maker and expiry with a ghost *Revoke*; a toast says
  *Invitation revoked*.
- A member sees the same lists without the buttons, and a line that only an admin removes or
  restores.

#### Import people

- The **Import people** wizard (docs/dev/02 §2.16) is a three-step page: a numbered step strip, a
  count-tile preview with a *left out, and why* card, then the import result and the photos,
  under one progress bar.
- The photo step has two ways in: a folder picker for a Monica dump, and a single *Store photos*
  button for a JSON export or a vCard.
- A vCard gets a fourth step, **review** (docs/dev/02 §2.16.2), between preview and import. A
  summary card first: how many contacts the file holds, count chips per kind, *Confirm all N
  strong matches* (primary) and *Skip the rest* (ghost).
- Then one card per contact to answer: a badge (green for a strong or changed match, amber for
  name only or several, plain for new) and why, the incoming contact beside the Stella person,
  *Would add* in `--success-text`, a conflict as a slim row — a small `--warning` icon
  with what differs, then *Stella* and *On the card* as two chips side by side, the picked one
  in `--primary-soft` with a `--primary` border; no box, so three conflicts stay short — and the four answers in a row. An answer folds the card to one
  line with *Change*; folded cards sink below the open ones.
- The contacts nobody matches are one checklist between the open and the folded cards: a row per
  contact (name, first email or phone), *Select all* / *Select none*, nothing ticked, and one
  button that adds the ticked ones and skips the rest.
- A sticky footer counts what is unanswered; *Import* stays disabled until it is none.
- On the upload step, *Skipped contacts* lists every skipped card (name, address book, day)
  with a ghost *Ask again*.
- With a linked Nextcloud book (docs/dev/02 §2.16.3), the upload step opens with its panel: the
  `sync` icon and *Nextcloud address book*, one line on what is kept in step, *Last synced …*
  (or *Not synced yet*; a `--warning` line when the last try failed), and a secondary *Sync
  now* whose icon spins while it runs. A sync's result is one line under it. While new cards
  wait, *N new cards to review* with a primary *Review* opens the same review as a file; while
  differences wait, a link names how many.

#### Relationship types

- **Relationship types** (docs/dev/02 §2.4) lists the household's own types as rows with a category
  dot and an *Edit* disclosure.
- Only where nothing uses the type, the row carries a `RemoveButton` with the usual Undo window;
  a type in use shows `used N×` in its place.
- The *Edit* disclosure ends with *Merge into another type*: a select of the types of the same
  shape and a secondary *Merge* button.
- A type an older import created before Stella had it built in carries a one-line hint with a
  primary *Merge into …* button under its row.
- The built-in types follow as a plain, actionless list under *Built in*.
- The page is admin only; members see why.

#### API tokens

- *API tokens* (docs/dev/02 §2.16.1) is every member's own page.
- A form (name, lifetime as a `select`, access as two radios — *Only read*, preselected, and
  *Read and write*, each with its one-line hint) stands above the list of the member's tokens:
  name, access, *valid until* / *expired on*, *last used*, and a ghost *Revoke* whose accessible
  name carries the token's name.
- Under the access choice one muted line says that a chat client in the cloud sends what it
  reads out of the house (docs/dev/02 §2.28.10) — said where the token is made, not later.
- A new token appears **once**, in a `--primary`-bordered panel on `--primary-soft` above the
  form, with *Copy*, a ready-to-paste `curl` line against this very instance and the MCP address
  (`<origin>/api/v1/mcp`) a chat client connects to. Nothing on the
  page can show it again.
- *Revoke* has **no undo toast**, unlike every other removal (§5.7).
- The page's icon is `apiToken` (a key), not `private`.

#### Calendar

- *Calendar* (docs/dev/02 §2.13.4) is every member's own page; its icon is `calendar`.
- Without a link: one card saying what the calendar holds (naming *Show on Home* and *Coming
  up*, and that open to-dos with a day come along) and the primary *Create calendar link*.
- A new link appears **once**, in the `--primary`-bordered panel on `--primary-soft`: the URL
  with *Copy*, *Add it to* with three pill toggles (*Google Calendar*, *iPhone*, *Other*) over
  three numbered steps for the chosen one, and *Done*. While it shows, it stands in for the
  link's row.
- With a link: *Your link* — a row with the `calendar` icon, *Calendar link*, *Created …* ·
  *last fetched …* / *not fetched yet*; under it secondary *Create a new link…*, ghost
  *Revoke…*, and the hint that a lost link is replaced, not shown again.
- Each opens a sunken confirm step in place of the buttons: *Replace the link?* (*Create new
  link* primary) or *Revoke the calendar link?* (*Revoke* in danger), *Keep it* focused. A
  revoke is confirmed in a toast without Undo.

### Why

The calendar link is shown once and confirmed before it is replaced or revoked because a
subscribed calendar that quietly stopped updating is noticed only when a birthday goes
unremarked; the steps per app are on the page because subscribing is the one part Stella cannot
do for the member.

The import's photo step differs by source because the formats differ: a Monica dump's pictures
are still on the Monica server, while a JSON export or a vCard carries them inside the file.

The review asks before it writes because a name is not an identity: a wrong *Same person*
would mix two people's facts. Most of an address book is people the family does not keep, so
the unmatched ones start unticked — adding is the choice, not skipping. A skip is for good, so
its way back sits where the next import starts.

The Nextcloud panel sits on the import page because a new card is reviewed exactly like a
file's; *Sync now* is there for someone who just added a contact on their phone and wants it
now rather than at the next opening.

The built-in types are listed without actions so their absence from the editable set reads as
deliberate.

Device unlock is a fact about this device, so it is shown and forgotten here, never listed
for other devices: Stella does not know them. Forgetting asks first because setting it up
again means the device's prompt once more; it removes nothing else.

The release line is a notice, not a banner: it informs and asks nothing.

Removing a member has no Undo window because sessions and tokens end at once, and an undo
would have to bring them back; the confirm step stands in for it, as for deleting a person.
*Restore* is the way back instead, a deliberate step of its own.

Restoring is confirmed too, though nothing is lost by it: it opens the door to the household
again, so it is weighed like the removal that closed it. Its submit is primary, not danger,
because nothing is removed.

A token is revoked because it may be in the wrong hands, and an undo grace period would be a
window for exactly those hands. `private` is about who sees a record, so tokens get their own
icon.
