# Concept: a local-model assistant in Stella

Status: **slices 1 and 2 built** (docs/dev/02 §2.28); slice 3 is design only. When a slice is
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
| **3 · MCP** | the slice-2 lookups as an MCP endpoint for outside clients (Open WebUI, Claude Code) | never |

## 2. Slice 1 — Sort it out

Built: docs/dev/02 §2.28, ADR-143. Open from it: *New person* from an open name's chip
(§2.28.3), and `relationship.add` as a further kind once the slice has proven itself.

## 3. Slice 2 — Ask

Built: docs/dev/02 §2.28.8–2.28.9, ADR-144. Mockup:
<https://claude.ai/artifact/9semPZPNk8KA9dbtzoniUf>. Open from it: a history of asked questions
(declined for now: nothing is stored), and, with a hosted provider, whether the member's own
private entries should still be read.

## 4. Slice 3 — MCP

- The slice-2 lookups (`person`, `upcoming`, `search`, §2.28.9) as MCP tools, served at
  `/api/v1/mcp` (Streamable HTTP) for MCP clients: Open WebUI, LM Studio, opencode, Claude Code.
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

None yet for slice 3; they are raised when it starts.
