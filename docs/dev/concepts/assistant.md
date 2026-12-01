# Concept: a local-model assistant in Stella

Status: **slice 1 built** (docs/dev/02 §2.28); slices 2 and 3 are design only. When a slice is
built its rules move into §2.28 and the docs it touches, and this file shrinks to what is still
open; once all are built it is deleted (concept retirement).

Mockup (slice 1): <https://claude.ai/artifact/Gcphmix2fUzDKy9qk4f32j>: interactive, desktop
and phone, light and dark, English and German, with the *not reachable* and *offline* states.

## 1. The idea

The owner writes down what happened in one free sentence and Stella files it: the moment, and
the things inside it — a gift idea, a to-do, a date, a fact. Later, the owner asks Stella a
question in the same field and gets an answer from the household's own records.

The model is the owner's **own, local** one (Ollama with a GPU on the *coolermaster*), so the
household's data never leaves the house; a hosted provider is possible but the operator's
explicit choice (§2.28). Stella talks to it over the OpenAI-compatible
`/v1/chat/completions` endpoint, which Ollama, llama.cpp, LM Studio and vLLM all serve; nothing
here is tied to one runtime or one model.

Three slices, each useful alone:

| Slice | What it does | Writes? |
|---|---|---|
| **1 · Sort it out** | free text in the composer → proposals the member ticks → the usual commands | only what the member confirmed |
| **2 · Ask** | a question in the composer → an answer from the records, with links | never |
| **3 · MCP** | the slice-2 read tools as an MCP endpoint for outside clients (Open WebUI, Claude Code) | never |

## 2. Slice 1 — Sort it out

Built: docs/dev/02 §2.28, ADR-143. Open from it: *New person* from an open name's chip
(§2.28.3), and `relationship.add` as a further kind once the slice has proven itself.

## 3. Slice 2 — Ask

- The composer recognises a question by an explicit switch, not by guessing: a second mode in
  the same field, **Ask** (*Fragen*), toggled beside the button, or the palette's *Ask Stella*.
  A moment that ends in a question mark must not turn into a query.
- Stella runs a short **tool loop** on the server: the model may call read tools, Stella runs
  them **as the asking member through `access/`**, hands back the result, at most 5 rounds.
  The tools: `find_people(query)`, `person_summary(id)` (fields, dates, open gifts and
  to-dos, recent moments, capped), `upcoming(days)`, `search(query)` (the existing search,
  §2.9).
- **Private entries**: the member's own private entries count — the model is local (with a
  hosted one, Ask must decide this anew); other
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

Slice 1's decisions (facts as notes, `gemma4:26b-a4b`, every member, the name, the phone's second
step, *Take all*) are in §2.28. For the later slices: the same model and the same rule that it
only ever proposes or reads.

## 6. Open questions for the owner

None yet for slices 2 and 3; they are raised when a slice starts.
