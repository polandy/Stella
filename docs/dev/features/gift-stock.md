# Concept: the assistant suggests from the gift stock

Status: **open** — phase 6 of the gift stock (*Geschenkvorrat*). The stock, *Assign…*, its photo,
picking from a person's card and the MCP tools are built; their rules live in docs/dev/02 §2.25.17
and §2.28.14, docs/dev/03 `gift_stock_item` and docs/dev/05 §5.5.21. Mockups:
`docs/dev/mockups/gift-stock/` (`stock-suggest-item.html`, and the *Ask the assistant* block of
`person-from-stock.html`). All names are invented.

## The wish

Have the assistant suggest whom an item could suit, and what from the stock suits a person or their
next birthday, from what Stella knows: wishes, interests, notes, age, the coming occasions, what they
got before. It adds to the deterministic shortlist of §2.25.17, which stays whole without it.

## The assistant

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
