# Concept: a local-model assistant in Stella

Status: **design only, awaiting the owner's go.** Nothing here is built yet. When a slice is,
its rules move into a new `docs/dev/features/2.28-assistant.md`, `docs/dev/04` (the port and
adapter), `docs/dev/07` (configuration), `docs/dev/design/screens/home.md` and
`docs/user/using-stella.md`, and this file shrinks to the slices still open; once all are
built it is deleted (concept retirement).

Mockup (slice 1): <https://claude.ai/artifact/Gcphmix2fUzDKy9qk4f32j>: interactive, desktop
and phone, light and dark, English and German, with the *not reachable* and *offline* states.

## 1. The idea

The owner writes down what happened in one free sentence and Stella files it: the moment, and
the things inside it — a gift idea, a to-do, a date, a fact. Later, the owner asks Stella a
question in the same field and gets an answer from the household's own records.

The model is the owner's **own, local** one (Ollama with a GPU on the *coolermaster*), so the
household's data never leaves the house. Stella talks to it over the OpenAI-compatible
`/v1/chat/completions` endpoint, which Ollama, llama.cpp, LM Studio and vLLM all serve; nothing
here is tied to one runtime or one model.

Three slices, each useful alone:

| Slice | What it does | Writes? |
|---|---|---|
| **1 · Sort it out** | free text in the composer → proposals the member ticks → the usual commands | only what the member confirmed |
| **2 · Ask** | a question in the composer → an answer from the records, with links | never |
| **3 · MCP** | the slice-2 read tools as an MCP endpoint for outside clients (Open WebUI, Claude Code) | never |

## 2. Slice 1 — Sort it out

### 2.1 The flow

1. The member types into *What happened?* as today, e.g. *Kaffee mit Anna, sie zieht im März
   nach Bern, wünscht sich ein Fondue-Set, ich soll ihr das Rezept schicken.*
2. Beside *Save* stands a second button, **Sort it out** (*Einsortieren*, with a new `sparkle` icon added to `Icon.svelte`).
   *Save* stays the primary and keeps doing exactly what it does now: the assistant is an
   offer, never a detour.
3. *Sort it out* sends the text to the server; the button shows *Reading…* and the field stays
   editable. A local GPU answers in a few seconds; past **30 s** the request is given up with
   *The assistant didn't answer in time* and the text is untouched.
4. Under the field a list of **proposals** opens, one row each:
   - **Moment** — always first, always proposed: the text as written, its `@`-mentions filled
     in for the people the model recognised (*Coffee with @Anna…*).
   - **Gift idea** for Anna: *Fondue set*.
   - **To-do** for Anna: *Send her the recipe*.
   - **Fact** on Anna: *Moving to Bern in March* (a note, `note.add`).
   Each row: the kind's icon, the text (editable in place), the person chip, and the checkbox
   at the **right end** (owner rule). All are ticked by default.
5. **Take all** (*Alle übernehmen*) is the primary button while every row is ticked and every
   person is clear: one tap files everything. Once a row is unticked it reads **Save 4 items**
   (*4 Einträge speichern*) and the list's head offers **Tick all** (*Alle anhaken*); while a
   person is still open (§2.3) it counts only the rows it can save. It files the ticked rows as one batch of the existing commands through the
   outbox — the same path as every other capture, so undo, the stream and the
   *Moment saved · Show* toast work as they do. Unticking everything but the moment equals a
   plain *Save*.
6. **On a phone** the proposals are a **second step** in the compose sheet, not a list under
   the field: *Sort it out* moves the sheet on to *Suggestions*, with the text as a two-line
   quote, the rows and the save buttons; **‹ Text** goes back to the field, where the button
   then reads *Suggestions (5)* (owner, 2026-12-01).
7. Editing the text after the proposals came back marks them stale (*The text changed ·
   Sort it out again*), so a saved proposal never disagrees with what the member sees.

### 2.2 What the model may propose

A fixed whitelist, each mapped onto a command that already exists:

| Proposal | Command | Fields the model fills |
|---|---|---|
| Moment | `moment.capture` | body with mentions |
| Fact | `note.add` | person, text |
| Gift idea | `gift.add` | person, title |
| To-do | `todo.add` | person, text, due day (optional) |
| Date | `date.add` | person, label, day (birthday, anniversary…) |
| Outing idea | `plan.add` | person(s), title, day (optional) |

Not proposed: edits, removals, relationships, tags, circles, new contact fields. Those either
change existing records (§2.4 below says why that is out) or need judgment the member makes
better on the person page. A later slice may add `relationship.add` once slice 1 has proven
itself.

**Visibility** is never the model's call: every proposal takes the composer's visibility, so
*shared by default* holds and a private moment's spin-offs are private too.

### 2.3 People

- The model gets the household's people as `id`, display name and nicknames — no notes, no
  dates, nothing else. A few hundred people fit easily into a prompt; it is also all the model
  needs to say who is meant.
- `@`-mentions the member already typed are **facts**, passed as such; the model does not
  second-guess them.
- A name the model cannot place, or one that fits two people (*Anna* Müller and *Anna*
  Keller), becomes a chip with a **question mark**: tapping it offers the candidates and
  *New person*, the composer's existing new-person path (`new:<key>`). A row whose person is
  still open cannot be saved; its checkbox is disabled with the reason beside it.
- Resolution is pure and test-first (`src/lib/assistant/resolve-people.ts`): the model names a
  person by id or by the name it read; Stella checks the id exists and is visible to the member,
  and otherwise matches the name itself. The model's word is never trusted unchecked.

### 2.4 Why proposals, never direct writes

- **Prompt injection.** A moment's text is the member's, but slice 2 will read notes others
  wrote. A rule that the model only ever proposes, and the member confirms, holds for every
  slice and needs no exceptions.
- **Small local models err.** A wrong gift idea filed silently is worse than no assistant.
- **No edits or removals**, so the worst a confirmed proposal does is add a row the member can
  undo.

### 2.5 Dates and language

- The prompt carries **today's date** in the household zone (`TZ`) and the weekday, so *next
  Friday* and *im März* become days; a month without a day becomes the date-less form the
  command already allows where it has one (`plan.add`), or the row asks for the day.
- The prompt is written in English; the model is told to keep the member's own words in the
  proposals' text, so German input gives German gift titles.

### 2.6 Architecture

- **Port** `LanguageModel` in `src/lib/server/domain/assistant/ports.ts`:
  `complete({ system, user, schema, signal }) → unknown` — one JSON answer to one prompt. The
  answer is `unknown` on purpose: the domain checks it.
- **Use-case** `sortItOut(deps, { member, text, mentions, today })` in
  `src/lib/server/domain/assistant/`: reads the visible people through `access/`, builds the
  prompt (pure, `src/lib/assistant/prompt.ts`), calls the port, reads the answer with Valibot
  against the **existing payload schemas** (`src/lib/commands/payloads.ts`), resolves people
  (§2.3) and returns proposals. Anything that does not read is dropped and counted: *1
  suggestion couldn't be read* rather than a silent loss.
- **Adapter** `src/lib/server/assistant/openai-compatible.ts`: one `fetch` to
  `/v1/chat/completions` with `response_format: { type: "json_schema", … }` (structured output,
  which Ollama supports), a timeout via `AbortSignal`. No SDK dependency.
- **Edge**: a form action on Home (`?/sortItOut`), so the session cookie and the usual CSRF
  rules apply. It returns proposals; saving goes through the ordinary commands, not a new path.
- **Configuration** (`src/env.ts`, `config.ts`, Valibot), optional like Immich:
  `STELLA_ASSISTANT_URL` (e.g. `http://coolermaster:11434/v1`), `STELLA_ASSISTANT_MODEL`
  (e.g. `qwen3:14b`), `STELLA_ASSISTANT_API_KEY` (optional, for a runtime that wants one).
  Without the URL the button does not exist.
- **Not logged.** Stella writes neither the text nor the model's answer to its logs.
- **Tests**: the pure parts test-first; the use-case against a fake `LanguageModel`; e2e
  against a deterministic fake adapter, never a real model in CI.

### 2.7 When the model is not there

- **Offline** (the PWA's outbox case): *Sort it out* is disabled with *Needs a connection*;
  *Save* works as ever.
- **The coolermaster is off or the model unloaded**: the request fails fast (connection
  refused) or times out; the message says *The assistant isn't reachable right now* and the
  text stays. No background health polling: the first try tells.
- **First request after idle** may take longer while Ollama loads the model; the 30 s budget
  is meant to cover that. `keep_alive` is the operator's choice in Ollama, not Stella's.

## 3. Slice 2 — Ask

- The composer recognises a question by an explicit switch, not by guessing: a second mode in
  the same field, **Ask** (*Fragen*), toggled beside the button, or the palette's *Ask Stella*.
  A moment that ends in a question mark must not turn into a query.
- Stella runs a short **tool loop** on the server: the model may call read tools, Stella runs
  them **as the asking member through `access/`**, hands back the result, at most 5 rounds.
  The tools: `find_people(query)`, `person_summary(id)` (fields, dates, open gifts and
  to-dos, recent moments, capped), `upcoming(days)`, `search(query)` (the existing search,
  §2.9).
- **Private entries**: the member's own private entries count — the model is local; other
  members' private entries are invisible anyway, since the tools go through `access/`. The
  answer is shown under the field and never stored.
- The answer names its sources as links (*from the moment of 3 May*, *Anna's gift ideas*), so
  every claim can be checked with one tap.
- Needs a model with dependable tool calls (Qwen3 14B or larger, gpt-oss 20B); the operator
  docs say so.

## 4. Slice 3 — MCP

- The slice-2 tools, unchanged, served at `/api/v1/mcp` (Streamable HTTP) for MCP clients:
  Open WebUI, LM Studio, opencode, Claude Code.
- Authenticated by the existing API tokens (`src/lib/server/auth/api-tokens.ts`), with a new
  **scope**: a token is `full` (today's) or `read`; the MCP endpoint takes `read` and `full`,
  and never writes.
- A cloud client (Claude) would send the household's data out of the house; the settings page
  that mints the token says so in one line. No OAuth, so no claude.ai remote connector: that
  would be its own decision.
- Dependency: `@modelcontextprotocol/sdk`, exact-pinned — or a hand-written JSON-RPC edge if
  the SDK turns out to drag in much; to be weighed when slice 3 starts.

## 5. Decisions

- **Facts become notes** on the person (`note.add`), so they stay on the person's page long
  after the moment has scrolled away (owner, 2026-12-01).
- **Model**: `qwen3:14b` is the documented default (owner, 2026-12-01).
- **Who**: every household member; no per-member switch (owner, 2026-12-01).
- **Name**: *Einsortieren* / *Sort it out* (owner, 2026-12-01).
- **Phone**: the proposals are a second step in the sheet (owner, 2026-12-01).
- **Take all**: one tap takes every proposal (owner's wish, 2026-12-01); it is the primary
  button's label while everything is ticked, not a second button beside it, so the bar keeps
  one primary.

## 6. Open questions for the owner

None left for slice 1.
