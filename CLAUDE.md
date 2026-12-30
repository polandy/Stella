# Stella (repo: ross)

Self-hosted, family **personal CRM** — a lean, intuitive alternative to Monica. The `docs/`
suite is the **source of truth**; this file only routes, and every coding agent shares it
(`GEMINI.md` imports it — don't fork the rules per tool).

> Open **only** the doc/source file your task touches. `02`, `04` and `05` are split one file
> per section: open the index (e.g. `docs/dev/02-features.md`), find the `§`, open that file.
> Keep this file and the docs free of duplication.

## Golden rules — full text `docs/dev/08-coding-guidelines.md`, read once

- **Test-first**, `bun run test`; no test may race — no sleeps, no wall clock (§8.4, §8.4.2).
- **Delivery loop**: implement + tests → owner verifies → **on their OK** the e2e (§8.4.1).
- **Framework-agnostic domain**: `src/lib/server/{domain,access}` is plain TS, no `$env`/`$app` (§8.1).
- **Ports & Adapters + DI**: use-cases take `deps`, never a singleton; pure logic takes none (§8.3).
- **Working agreement**: worktree beside the checkout → PR with UI + docs → `/pr-review` → wait
  for the go-ahead; at most two feature PRs open; English throughout (§8.10).
- **Minimal exposure and deps, strict TS (no `any`), fail loud, names say what, comments say why** (§8.1–8.2).

## Test and review quality — every agent, Claude and opencode alike

- **A test must fail for a wrong result**: assert the specific error (exact message or type), no
  assertion-free subtests, no test that passes on an empty render.
- **Before committing, walk the degenerate states** — empty, default values/filters, error path,
  multi-digit numbering (2.10 vs 2.2), ranges — and cover each that applies with a test.
- **Apply every review suggestion or state why not**; never ignore one.
- **The first commit subject describes the whole branch** (it becomes the PR title).
- **A review says Ready only with no open finding**; it checks whether new tests could pass for a
  wrong result, what the change does in degenerate states, and that the PR title matches the diff.

## Commands

**`bun run verify:changed`** checks what you changed; run it before you say done
(§8.4.3; it is not the whole CI). A Stop hook asks for it; to stop without green, end with `BLOCKED: <why>`,
e.g. `BLOCKED: tests ready` (§8.4.4) · `bun run test` (unit: `bun test src`) · `bun run test:coverage && bun run coverage:changed` (CI
fails a changed line no unit test runs, §8.4) · `bun run test:e2e` (Playwright — the whole suite
only in CI; a new or changed spec runs alone locally first, `./e2e/run.sh e2e/<spec>.spec.ts`,
and is pushed once green) · `scripts/ci-failures.sh <PR>` (only the failures of a red run). The
rest is in `package.json` · a width check in a spec is `atPhoneLooks` from `e2e/width.ts`.

## Stack — `docs/dev/04-architecture.md`

Bun · SvelteKit (Svelte 5, runes) · SQLite WAL + Drizzle · Tailwind v4 + Catppuccin tokens ·
`adapter-node` under Bun · Argon2id passwords · OIDC/Authelia SSO.

## Code map — one clause per folder group; the full tree is `docs/dev/04` §4.3, the words `docs/dev/03` §3.0

| Path | Responsibility |
|---|---|
| `src/lib/server/services/` | the composition root — the only module wiring adapters into `deps`; builds `AppServices` once per process, handed to routes as `locals.services`; only routes and hooks import it by value |
| `src/lib/server/config.ts` | env parsing (Valibot) — the only `$app/env/private` reader; `src/env.ts` declares the variables |
| `src/lib/server/db/` | Drizzle schema in `schema/`, one file per context (`docs/dev/03`), `bun:sqlite` client, one adapter per port |
| `src/lib/server/access/` | **central** ACL / visibility (`docs/dev/03` §3.7) — the *only* authz path |
| `src/lib/server/domain/` | use-cases, test-first; `commands/` applies a command once |
| `src/lib/server/{auth,immich,commands,…}/` | infrastructure and edge helpers: sessions + OIDC, the Immich gateway, the command wire edge, media store, HTTP helpers |
| `src/lib/{calendar,commands,people,gifts,plans,todos,surprise,links,memories,hashtags,immich,import-match,kinship,motion,privacy,pwa,search,share,stream,suggestions,surnames,sync,ui,when}/` | **pure** decisions, test-first; a `*.svelte.ts` beside one is its browser adapter |
| `src/lib/graph/` | pure `model/`, `layout/`, `keyboard.ts`, `phone-map.ts`; `cytoscape/` renders, no logic |
| `src/routes/` | thin edges: `load` / form actions / `+server.ts`; big pages colocate `load.ts` + `actions/` |
| `src/lib/{relationships,circles,story,mentions,dates,media,undo,archive,forms}/` | client-safe helpers per concept, not lint-guarded as pure |
| `src/lib/components/` | `ui/` the design system, `<feature>/` the rest (`docs/dev/05` §5.7) |
| `src/lib/i18n/` | languages, catalogues `en` + `de`, translator — **all UI copy** (`docs/dev/02` §2.19) |
| `src/lib/design/tokens.ts`, `src/app.css` | the token table and its three layers — the only places that build a colour token |

## Docs index — open the single relevant one

Never open whole, `grep` for the heading: `docs/user/using-stella.md`, the decision log
(`docs/dev/architecture/4.9-*`), mockup HTML.

All under `docs/dev/` (`docs/user/` holds the user and operator guides).
`01` vision · `02` features · `03` data-model · `04` architecture · `05` ui-design-system ·
`06` roadmap · `07` deployment · `08` coding-guidelines. A screen's rules (`05` §5.5) live one
file per screen in `docs/dev/design/screens/` — *Intent*, *Rules*, *Why*. User docs
`docs/user/install.md` and `docs/user/using-stella.md` stay in sync with behaviour.

## Non-negotiables

- **English and German both complete.** No user-visible string in a component or route:
  `t()` from `useI18n()`, `say(locals, …)`, domain errors carry a `Phrase` (`docs/dev/08` §8.7).
- **Semantic tokens** (`--fg`, `--primary`, `--accent-*`, …), never `--ctp-*` or hex; icons
  from `Icon.svelte`, no emoji (`docs/dev/05` §5.2.2, §5.9).
- All data access flows through `src/lib/server/access/`; never query the DB from routes or components.
- A model or behaviour change updates the matching `docs/` file in the same change.
- A change a person sees adds to `whatsnew.md`: skill `.claude/skills/whatsnew/SKILL.md` (spec `docs/dev/09`).
- **`docs/` has exactly two folders**: `docs/user/` (user and operator docs: manual, install,
  usage, configuration) and `docs/dev/` (ADRs, specs, plan, architecture, reviews, mockups, developer
  runbooks). A new document goes into one of them; when unsure, `docs/dev/`.
- **Exact-pinned dependencies**, `bun.lock` committed, installs `--frozen-lockfile` (§8.8);
  **Conventional Commits**, releases by release-please (§8.9).
