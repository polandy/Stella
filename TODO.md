# TODO

Open implementation work, in order. A finished item is deleted in the PR that finishes it.

## TypeScript 7 (after the SvelteKit 3 migration, 2026-11-19)

`typescript` stays on 6.0.3 and `.github/dependabot.yml` ignores its major: SvelteKit 3 peers on
TypeScript 6, and TypeScript 7 (the native compiler) has no `ts.sys`, which Kit's sync reads.
Move once Kit supports it, and drop the ignore.

## Gifts: givers, occasions and stock (owner study 2026-11, ADR-140)

PR 1, the giver on a gift, PR 2, the card by occasion with *Erledigt* / *Besorgt…* and
`stored_at`, PR 3, *Nachtragen…*, PR 4, `/gifts` by occasion, PR 5, the giver's *Schenkt* tab, PR 6, the rest of the card (docs/dev/02 §2.25.2, §2.25.3, §2.25.6, §2.25.9, §2.25.13–§2.25.15), and the stock with *Assign…* (§2.25.17), are done. The rest, one PR each, in order:

- **Share ideas…**: free ideas exclude *Wir* and procured ones.
- **A giver on an idea for several** (`gift_group`): PR 1 sets it per gift only.

## Kept entries: two silent failures (reviews of #861 and #867)

Found by reading `src/lib/pwa/`; prove each with a failing test first (docs/dev/02 §2.18.1).

- **A refused *Discard* says nothing**: `outbox.discard` answers false when the entry is on its way,
  and `KeptItem` and `KeptChip` ignore it. Say why, in the words and place the app already uses.
- **A failed `putBack` write** leaves entries an *Edit* kept out of a send standing as *sending* until
  Stella is opened again. They must wait again and be offered.
