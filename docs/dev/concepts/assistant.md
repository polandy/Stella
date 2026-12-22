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

Built: docs/dev/02 §2.28, ADR-143. What is open from it, a new person and
relationships among them, is planned in [`assistant-actions.md`](assistant-actions.md) §11, approved on
2026-12-22.

## 3. Slice 2 — Ask

Built: docs/dev/02 §2.28.8–2.28.9, ADR-144. Mockup:
<https://claude.ai/artifact/9semPZPNk8KA9dbtzoniUf>. Open from it: a history of asked questions
(declined for now: nothing is stored), and, with a hosted provider, whether the member's own
private entries should still be read.

## 4. Slice 3 — MCP

- **One tool layer** (owner, 2026-12-20; built with person facts, §2.28.10): tool names, JSON
  schemas and handlers in `src/lib/assistant/tools.ts` and `src/lib/server/domain/assistant/tools.ts`,
  used by *Sort it out*'s tool calling and by the MCP endpoint alike — no second vocabulary.
- The read tools (`person`, `upcoming`, `search`, §2.28.9) served at `/api/v1/mcp`
  (Streamable HTTP) for MCP clients: Open WebUI, LM Studio, opencode, Claude Code.
- **Writes too** (owner decision 2026-12-20, overriding the earlier read-only line): the propose
  tools become write tools on the endpoint — at least person facts, gift (also given) and moment,
  the same commands *Sort it out* proposes — each applied through the existing command
  (validation, history, undo as a UI edit). *Sort it out* still only proposes; there the member
  ticks.
- Authenticated by the existing API tokens (`src/lib/server/auth/api-tokens.ts`), with a new
  **access**: a token is `full` (today's) or `read`. A `read` token sees the read tools only
  and a write call from it is refused; writes need `full`. Both are tested, the refusal too.
- **Split** (owner's rule, 2026-12-20): the tool layer and *Sort it out* on it shipped first; the
  endpoint with its read and write tools and the token access followed (§2.28.10 lists the tools).
- A cloud client (Claude) would send the household's data out of the house; the settings page
  that mints the token says so in one line. No OAuth, so no claude.ai remote connector: that
  would be its own decision.
- Dependency: none — a hand-written JSON-RPC 2.0 edge (`src/lib/server/mcp/`); the SDK would
  drag in express, zod and cors for four stateless methods.

## 5. Decisions

Slice 1's decisions (facts as notes, `gemma4:26b-a4b`, every member, the name, the phone's second
step, *Take all*) are in §2.28. For the later slices: the same model and the same rule that it
only ever proposes or reads.

## 6. Open questions for the owner

None yet for slice 3; they are raised when it starts.
