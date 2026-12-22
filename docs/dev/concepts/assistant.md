# Concept: a local-model assistant in Stella

Status: **all three slices built** (docs/dev/02 §2.28). When a slice is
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
| **3 · MCP** | the slice-2 lookups and write tools as an MCP endpoint for outside clients (Open WebUI, Claude Code) | what the client calls |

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

Built: docs/dev/02 §2.28.10 (the shared tool layer, the endpoint, its read and write tools and the
token access). No OAuth, so no claude.ai remote connector: that would be its own decision. A change
to the write tools, propose and confirm, is planned in
[`assistant-actions.md`](assistant-actions.md) §8.

## 5. Decisions

Slice 1's decisions (facts as notes, `gemma4:26b-mlx`, every member, the name, the phone's second
step) are in §2.28; its *Take all* button has since given way to the primary that counts the
ticked rows (§2.28.1).
