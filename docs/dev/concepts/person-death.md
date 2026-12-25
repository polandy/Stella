# Concept: relationships of a person who has died

Status: **approved by the owner on 2026-12-25; S1 to S5 are built.** Concept and mockup are approved as a
whole, with all recommendations. Code read at `95ffd701`. Paths are relative to the repo root.

Mockup: [`docs/dev/mockups/person-death.html`](../mockups/person-death.html), interactive, steps 1–11.

## 1. Decisions in one screen

| # | Decision | Reason |
|---|---|---|
| D1 | **Widowed is derived, never stored.** A `partner`/`spouse` tie reads *widowed* when it is stored `current` and at least one end is deceased. | One source of truth: the contact's death (`contact.is_deceased`, `death_date`). No migration, no backfill, nothing to restore. |
| D2 | A tie stored `former` whose `until_date` equals the death day also reads *widowed*. | People who worked around the gap by typing the death day as the end are read right without touching their data. |
| D3 | The end of a widowed tie is the death day; with both dead, the earlier known one; with no known day, open. | Follows the death when the day is added or changed later. |
| D4 | A widowed tie does not block a new partnership. | The owner's order. Only the exclusion check changes its notion of "holding": `exclusionFactsFrom` (`src/lib/server/domain/relationships/exclusions.ts`) picks the pairs that hold, and `src/lib/server/domain/import/api/plan-relationships.ts` does the same on its own. |
| D5 | Kinship keeps deriving through a widowed tie (unlike a *former* one). | A mother-in-law stays one after the death. |
| D6 | **Died …** in the person's ⋯ menu, directly above *Archive*, opens the existing dates editor on the death form. | Found at once; no second editor. The quiet button in the dates editor stays. |
| D7 | A dagger (†) follows the name of a deceased person in the People card (entered and derived) and on the map and tree. | Quiet, known, text only (no emoji, no new icon); in `--fg-subtle`, with a screen-reader word. |
| D8 | *Not deceased* writes only the contact. It is refused while the survivor has another holding partnership the actor can see. | Otherwise the take-back would silently create two current partnerships. |
| D9 | Other relationship kinds are not touched. | See §7. |

## 2. Data model: derived or stored

**Stored** (`relationship.status = 'widowed'`, written by `contact.setDeath`):
- needs a migration for the new value plus a backfill of every deceased person's current partnership;
- needs the prior state remembered somewhere so *Not deceased* can restore it (was it current? did it have an until day?);
- every write path must repeat the logic: form action, command handler, change-set inverse, merge (deceased is OR-ed), Monica import, API import, archive restore, assistant proposals; any path that forgets leaves a "current" marriage to a dead person, which is today's bug;
- a hand edit between death and take-back makes the restore ambiguous.

**Derived** (chosen):
- one pure function, e.g. `src/lib/relationships/widowed.ts`: `tieReading({ typeKey, status, untilDate }, a, b)` → `{ reading: 'current' | 'widowed' | 'former', endDay? }`, where `a`/`b` carry `isDeceased` and `deathDate`;
- every reader goes through it; no reader looks at `status` alone for partner types;
- cost: readers that today get only the relationship row must also get the two death facts (the graph source already carries `deceased`; the relationship list query and the exclusion facts need them added).

No migration. `docs/dev/03-data-model.md` gains one sentence under `relationship.status`: widowed is a reading, not a value.

Rules of the function, in order:
1. type not `partner`/`spouse` → stored status, unchanged;
2. stored `former` and (`until_date` ≠ death day of either end, or nobody dead) → *former*;
3. stored `former` and `until_date` = the death day of either end (same stored value, no fuzzy match) → *widowed*, end as in rule 5;
4. stored `current` and nobody dead → *current*;
5. stored `current` and someone dead → *widowed*, end = earliest known death day, else none (D3; rule 3 takes its end from here too).
If the end would lie before `since_date`, the span is not shown (the word stays).

Built in S2:
- A claim about a partnership with somebody who has died never counts as holding. So the order of entry does not
  matter: a late spouse can be entered, or an existing tie to them corrected, beside a new partner.
- Step terms reach through a widowed tie only to children born on or before its end day; a step-sibling needs both
  children to be. Dates are compared as far as both go, and an unknown one rules nobody out. In-laws are not limited.
- The add form's second-parent offer still names a late partner, as before; with a new partner beside them it names
  nobody. Which children that offer fits by date is S5 (below).

Built in S5:
- A late partner is a likely other parent only for a child born on or before the end day, compared as far as both
  dates go; an unknown date rules nobody out. This holds for the add form's offer and for rule L3's question. A child
  born after it is offered the one new partner, as if the late one were not there.
- The assistant's review card of a death carries the §3 hint sentence under its own effect line, for the person's
  holding partnership among the ties the member sees; none once a death is on record.
- The brief reads who has died from the tie or the derived relative itself, so *died* stands there with or without a
  birthday on record.
- Import, merge and archive restore write nothing new; regression tests hold that each leaves a stored *current* tie
  to a dead person, which reads *widowed*.

## 3. Where a death is recorded

- New entry in `recordMenu` (`src/lib/people/identity-card.ts`), above *Archive*, icon `calendar`: **DE "Gestorben …" / EN "Died …"**. Same label whether or not a death is on record, so the menu never changes shape.
- It opens the dates editor (existing `datesEditorPath`) with the death form open; when a death is on record, with the recorded line (*Change the day*, *Not deceased*) in view.
- The form gains one hint line, only when the person has a holding partnership the actor can see:
  - DE "Die Ehe mit {name} endet mit dem Tod und gilt als verwitwet." / "Die Partnerschaft mit {name} endet mit dem Tod und gilt als verwitwet."
  - EN "The marriage to {name} ends with the death and reads as widowed." / "The partnership with {name} ends with the death and reads as widowed."
- Built in S1: the entry is a link to `?edit=dates&died=1` (`deathEditorPath`); the hint reads the person's already
  visibility-filtered ties (`holdingPartner`: a *current* spouse or partner tie, a marriage named before a
  partnership) and shows only while nobody is recorded as dead; no new load query.
- One writer stays: `contact.setDeath` (`src/lib/server/domain/contacts/profile.ts`). The menu entry is a link, not a form.

Built in S3:
- The refusal (D8) is one guard, `takeBackGuard` (`src/lib/server/domain/relationships/take-back-death.ts`), handed to
  and asked by
  `setDeath` and by the change-set inverse, which puts the values back without that use-case. It looks at the ties
  stored *current*: one stored *former* reads former again.
- Undoing a change set answers the same sentence and undoes nothing of the set, so it can be undone once one of
  the two partnerships is former. Leaving only the death in place would not say why.
- The sentence stands under the recorded line, not on the day's form.

## 4. Cases

| Case | What happens |
|---|---|
| Day known | Tie reads *widowed*, span "1988–2021". |
| Day unknown | *widowed*, span "1988–†" (no since day: just the word). |
| Day added or changed later | Span follows; nothing is written to the tie. |
| Taken back | Tie reads *current* again; a D2 tie reads *former* again, as stored. |
| Taken back while the survivor has a new partner | Refused (D8): DE "{survivor} ist inzwischen mit {new} zusammen, und diese Partnerschaft besteht noch. Setze zuerst eine der beiden auf ehemalig." EN "{survivor} is with {new} by now, and that partnership still holds. Set one of the two to former first." Scoped to ties the actor can see, like every exclusion refusal; a tie the actor cannot see does not block and is not named. |
| Tie edited by hand in between | The stored row wins. Set to *former* (say, divorced before the death): reads *former*, kinship stops deriving, the death no longer matters to it. Set back to *current*: reads *widowed*. |
| Edit form of a widowed tie stored `current` | The status select shows **verwitwet / widowed** where *aktuell / current* stands (same stored value), *ehemalig / former* stays choosable. The until field is hidden while *widowed* is selected: the end is the death, changed on the person. It stands after the status in the edit form, so choosing *former* opens it without moving the select. An until day once planned and passed since is kept, and does not turn the tie *former* on save. |
| Edit form of a D2 tie (stored `former`) | **verwitwet / widowed** labels the stored `former` value, where *ehemalig / former* stands; *aktuell / current* stays choosable. The until field is hidden while *widowed* is selected, and saving keeps status and until day as stored. |
| Both partners dead | *widowed* on both pages, end = the earlier known day. |
| No since day on the tie | *widowed*, then "bis 3. März 2021" / "until 3 March 2021"; with neither day just the word. |
| Tie already *former* | Stays *former* (except D2). A divorce is not rewritten by a later death. |
| Existing until day | A past until day already stores *former* today (§2.4), so it falls under the row above. |
| Second holding partnership of the deceased (legacy data) | Each reads *widowed*; nothing is merged or guessed. |
| Monica / API import | Write as today. An imported deceased person's partnership reads *widowed* at once. |
| Merge | `is_deceased` is OR-ed as today; the merged person's ties read through the same function. No new merge rule. |
| Archive restore | Restores contact and tie rows as stored; the reading follows. No archive version bump. |
| Offline commands | `contact.setDeath` is replayed as today. The D8 refusal comes back as an ordinary command rejection carrying its `Phrase`. |
| Assistant `setDeath` | Same command, same guard on its inverse. The review card shows the §3 hint line. |
| Private ties | The reading needs the death of a person the viewer already sees (a tie is only visible with both ends). No new fact is exposed. The hint line and the refusal name only people and ties the actor can see. |
| Who may change | Whoever may edit the contact, as today. No relationship permission is needed, because no relationship is written. |

## 5. What each view shows

| View | Shows |
|---|---|
| Survivor's page, People card | Tile "Karl Brunner †", detail "Ehemann · verwitwet · 1988–2021" / "Husband · widowed · 1988–2021". Order within a group: a widowed tie ranks by its role like a current one, directly after a current partner (a current *partner* comes before a late *spouse*); only *former* goes last. The derived block ("Schwiegermutter · über Karl Brunner") stays. Dagger on every deceased person, entered or derived. |
| Late person's page | Unchanged identity card: *Gestorben / Died* fact, no age. No dagger on the page's own name. People card: "Anna Brunner", "Ehefrau · verwitwet · 1988–2021". |
| Add form on the survivor | A new *Partner von* is accepted. While the partner lives, today's refusal stays. |
| Map and tree | Line solid like a current one (dashed stays for *former* only); the *Former links* switch does not hide it. Role under the name "Ehemann · verwitwet" / "Husband · widowed"; line name "Ehepartner von · verwitwet" / "Spouse of · widowed". Dagger after the name; the existing desaturation stays. |
| Print (tree export) | Existing years line ("1958–2021") stays; role line as on the tree. |
| Brief | Unchanged: the late spouse stays listed with the existing word "verstorben / died" (`closeFamily` skips only *former*; a D2 tie must now be kept too). |

Words: status **verwitwet / widowed**; screen-reader text of the dagger "(verstorben)" / "(deceased)".

Only removal, named: the tile of a widowed tie shows the span "1988–2021" instead of "seit 12. Juni 1988"; the exact day stays in the edit form.

## 6. People already recorded as deceased

Nothing to run. From the deploy on, their stored-`current` partnership reads *widowed*, the survivor can get a new partner, kinship through them is as before. Their already-*former* ties stay *former* unless the until day is the death day (D2).

## 7. Other relationship kinds

- Parent, child, sibling, derived kinship: stay (owner's order); the dagger says the rest.
- *Cares for*, friend, colleague, custom types: not touched. No rule reads them for exclusivity, so nothing is blocked by a death; an end day cannot be inferred (care often ends before the death); and "former friend" would say something false. The dagger carries the meaning.
- Not touched on purpose, possible follow-ups: the survivor's wedding anniversary date and its reminder (a date on the contact, not on the tie; mute it with the existing *Hide for good*), and home membership (*Moved out* stays manual).

## 8. Known limits

- At 390 px the two-column tile cuts the detail at "Ehemann · verwit…" (the existing one-line rule; *ehemalig* cuts the same way today). The title attribute and the edit form carry the full line, the dagger carries the meaning.
- "Widowed" is also the word for an unmarried partnership. One word for both keeps the status list at three; the type name beside it ("Partner · verwitwet") says which it was.
- D8 looks only at ties the actor sees; with a private new partnership a take-back can leave two current ties, exactly as an add can today.

## 9. Slices

Each slice: unit tests first, docs in the same PR, the e2e after the owner's OK (§8.4.1). S2 and S3 ship in the same release.

**S1 — Find it** (Sonnet)
- Code: `src/lib/people/identity-card.ts` (+ test), `src/lib/components/person/IdentityMenu.svelte`, `src/lib/components/person/RecordActions.svelte`, `src/lib/components/person/DatesEditor.svelte`, `src/lib/components/person/DeathEditor.svelte`, `src/routes/(app)/contacts/[id]/` load (holding partner for the hint), `src/lib/i18n/messages/{de,en}/dates.ts`, `src/lib/i18n/messages/{de,en}/contact.ts`.
- Tests: menu order and constant label in both states; editor opens on the form / on the recorded line; hint absent without a partnership, with a *former* one, with one the actor cannot see; spouse vs partner wording.
- Docs: `docs/dev/features/2.13-important-dates-reminders.md` §2.13.6, `docs/dev/design/screens/person.md`, `docs/user/using-stella.md`. E2e: `e2e/person-death.spec.ts`.

**S2 — Widowed reading** (Opus: touches the exclusion and kinship invariants)
- Code: new `src/lib/relationships/widowed.ts` (+ test); `src/lib/relationships/{status,period,labels,people-groups,exclusions}.ts`; `src/lib/server/domain/relationships/{exclusions,details,edit}.ts`; `src/lib/server/domain/import/api/plan-relationships.ts` (its own holding filter); `src/lib/immich/together.ts` (reads `status`); `src/lib/kinship/{graph-of,kin-links}.ts`; the relationship list query in `src/lib/server/db/` (death facts of both ends); `src/lib/components/person/{RelationshipList,RelationshipEditForm}.svelte`; `src/lib/people/brief.ts`; `src/lib/i18n/messages/{de,en}/relationships.ts`.
- Tests: the five rules of §2 one by one; both dead; no day; day before since; non-partner type untouched; new partner accepted after a death and refused before; in-laws derived through widowed and not through former; step terms only for children born on or before the end day (unknown dates do not rule out); order: widowed ranks by role like current, directly after a current partner, former last; dagger on entered and derived tiles; the tile box does not move when the label changes (`atPhoneLooks`).
- Docs: `docs/dev/features/2.4-relationships.md`, `docs/dev/03-data-model.md`, `docs/dev/design/screens/person.md`, `docs/user/using-stella.md`. E2e: `e2e/former-partner-kinship.spec.ts`, `e2e/relationship-details.spec.ts`, `e2e/kinship.spec.ts`.

**S3 — Taking back safely** (Sonnet)
- Code: `src/lib/server/domain/contacts/profile.ts` (guard + error with `Phrase`), `src/lib/server/commands/handlers.ts`, `src/lib/server/domain/change-sets/change-inverses.ts`, `src/routes/(app)/contacts/[id]/actions/dates.ts` (+ test), `src/lib/components/person/DeathEditor.svelte`, `src/lib/i18n/messages/{de,en}/errors.ts`.
- Tests: refused with the exact message; allowed when the new tie is *former*, or unseen by the actor; same refusal through the command and through a change-set inverse; day change is never refused.
- Docs: §2.13.6, `docs/user/using-stella.md`. E2e: `e2e/person-death.spec.ts`.

**S4 — Map, tree, print** (Sonnet)
- Code: `src/lib/graph/edge-words.ts`, `src/lib/graph/model/{tree-roles,person-map,view-filters,types}.ts`, `src/lib/graph/{phone-tree,tree-export}.ts`, `src/lib/graph/cytoscape/` (line style), `src/lib/server/db/graph-repository.ts`, `src/lib/components/graph/{GraphNodePeek,PhoneFamilyTree}.svelte`.
- Tests: solid line for widowed, dashed for former; *Former links* off keeps widowed; role and line words in both languages; dagger in labels; print scene unchanged but for the role line.
- Docs: `docs/dev/design/screens/graph.md`, `docs/dev/05-ui-design-system.md` §5.8. E2e: `e2e/graph-former-links.spec.ts`, `e2e/phone-family-tree.spec.ts`, `e2e/graph-tree-export.spec.ts`.

Built in S4:
- The † is part of the name on the canvas, so it takes the name's colour, not `--fg-subtle`. The printed or
  pictured tree writes none after names; its years line stays as it was (§5).
- It also follows the name in the peek panel and the person-page preview picture; the keyboard cursor and the
  phone tree's accessible names say *(deceased)*. Names inside a shelf caption ("Friend of Hans") stay plain.
- The phone tree keeps its dashed partner lines: a widowed one is dashed like a current one, only a former one is
  faded. On its own row current partners stand before late ones, late ones before former ones.

**S5 — Edges** (Sonnet)
- Code: `src/lib/assistant/{person-change,review-records}.ts` (hint on the review card); `src/lib/suggestions/rules/links.ts` (a late partner stays a likely co-parent for children born on or before the death; optional).
- Regression tests only, no new write: `src/lib/server/db/contact-merge.ts`, `src/lib/server/domain/import/monica/plan-contacts.ts`, `src/lib/server/domain/import/api/plan-relationships.ts`, `src/lib/server/domain/archive/restore-relationships.ts` — each ends with a deceased person whose stored-`current` partnership reads *widowed*.
- Docs: `docs/dev/concepts/assistant-actions.md` if the card wording is listed there. E2e: `e2e/person-brief.spec.ts`, `e2e/merge-links.spec.ts`.
