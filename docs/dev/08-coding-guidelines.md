# 08 — Coding Guidelines

How we write code for Stella. These are binding conventions, not suggestions. When a
rule and pragmatism genuinely conflict, favor readability and testability.

## 8.1 Core principles (agreed)

1. **Test-first (TDD).** Specify behavior with a failing test, then write the minimal
   implementation to make it pass, then refactor. No production logic without a test that
   described it first.
2. **Clean, readable code** over cleverness. Code is read far more often than written.
3. **Encapsulation & single responsibility.** Each unit owns its data and behavior and has
   one reason to change. Objects/modules hide their internals.
4. **Minimal exposure.** Export/expose as little as possible. Default to private; make
   things public deliberately.
5. **Descriptive names.** Prefer a longer, clear name over a short, cryptic one.
   `resolveReverseRelationshipLabel` beats `revLbl`.
6. **Well-sliced, testable units.** Small functions, low complexity, easy to test in
   isolation.
7. **Minimal dependencies.** Prefer the standard library and built-in platform APIs
   (Bun, Web APIs). Every new dependency must earn its place.

## 8.2 Additions we also follow

8. **Framework-agnostic domain layer.** Business logic lives in `src/lib/server/domain`
   and `src/lib/server/access` as plain TypeScript with no SvelteKit/HTTP imports. The
   framework (routes, hooks, `$env`, `$app`) stays at the edges and is thin. This is what
   makes domain logic unit-testable with `bun test` and no framework bootstrapping.
9. **Dependency injection over globals.** Domain functions receive their collaborators
   (a `db` handle/repository, a `clock`, an `idGenerator`) as arguments. No reaching into
   module-level singletons from within domain logic. The edge wires the real
   implementations; tests pass fakes.
10. **Determinism.** No `Date.now()` / `Math.random()` / `crypto.randomUUID()` buried in
    logic. Inject a `Clock` and an `IdGenerator` so tests are deterministic and fast. The
    edge is no exception: a route that needs today's date asks `todayFor(clock)`
    (`src/lib/dates/today.ts`) with the server's `systemClock`, so it and the use-cases agree
    on what day it is. A component takes that day from its page data and reads it through
    `writersDay(data.today, browser ? deviceDay() : null)`, so the server and the browser draw
    the same day and a page kept on the device for days still moves forward. A browser module
    reads the wall clock only through `deviceClock` (`src/lib/dates/device-clock.svelte.ts`), and
    a command gets its `issuedAt` from `issueCommand()` (`src/lib/commands/issue.svelte.ts`); the
    lint rule fails a bare `Date.now()` or `new Date()` in a `.svelte` file or a `.svelte.ts`
    adapter beside the few that own a timer; randomness (a
    circle's suggested colour) comes off `locals.services` like the clock.
    Deliberately expensive work is injectable for the same reason — the demo seed takes its
    password hasher, so only the case that is about Argon2id pays for it. Where a test would
    otherwise wait and hope, the production code publishes the state instead: the explorer's
    canvas carries `data-layout="settled"` once its layout has stopped moving the nodes, so
    a click can be aimed rather than retried. It also carries `data-canvas-width`, the width it
    is drawn at, which trails a resize by Cytoscape's debounce: a width check waits for it.
11. **Fail loud.** Validate at boundaries (Valibot) and throw on misconfiguration/invalid
    state rather than limping on with bad data. One shape, one schema: a form action that
    builds a command reads it with that command's schema (`fromFormData`, docs/dev/04 §4.11.2)
    rather than declaring the fields again. No empty `catch {}` that swallows errors,
    and no `catch` that turns an unexpected error into a user message: only an expected,
    typed refusal (`TranslatableError`) is answered; everything else reaches `handleError`,
    which logs it with the request id (docs/dev/04 §4.4).
12. **Strict typing.** `strict` TypeScript, no `any` (use `unknown` + narrowing). Make
    illegal states unrepresentable with the type system where practical.
13. **Test behavior, not implementation.** Assert observable outcomes through the public
    API. Avoid tests coupled to internal structure — they should survive refactors.
14. **Immutability & pure functions** where reasonable. Prefer returning new values over
    mutating arguments; isolate side effects.
15. **Comments explain _why_.** The code shows _what_. Comment intent, trade-offs, and
    non-obvious constraints — not the obvious. The `local/comment-style` lint rule
    (`eslint-rules/comment-style.js`) keeps them short: a comment is `//` lines, never a `/* */`
    block (JSDoc and tool directives stay), and one line is at most 200 characters. The files
    whose comments predate it are listed in `comment-style-files.json`;
    `src/comment-style.test.ts` fails on a stale entry or a longer list than its fixed bound,
    so the list only shrinks.
16. **YAGNI.** Build what the current milestone needs. The specs leave doors open (e.g.
    multi-tenancy) without paying for them now.
17. **Consistency.** Follow existing patterns in the codebase over personal preference.
    A source file past 350 lines draws a `max-lines` warning; the files already past it are listed
    in `long-files.json`; `src/long-files.test.ts` fails on a stale entry, an unlisted long file or
    a longer list than its fixed bound, so the list only shrinks.
    Stricter TypeScript is a ratchet: `tsconfig.strict.json` adds `noUncheckedIndexedAccess` and
    `exactOptionalPropertyTypes`, and `bun run types:ratchet` (CI) compares the per-file error
    counts to `types-baseline.json`. A file with more errors than recorded, or a new one, fails;
    fewer fails too until `bun run types:ratchet --update` records it, so the baseline only
    shrinks. The module boundaries are the `no-restricted-imports` rules below and the
    `boundary.test.ts` files.
18. **Automated formatting & linting.** Formatting is not a code-review topic; a tool
    decides it. Prettier (`.prettierrc`, whose Tailwind plugin also orders classes) formats;
    ESLint (`eslint.config.js`) lints. `bun run format` rewrites,
    `bun run lint` checks both and runs in CI; each custom message states the fix, see
    `lint-rules.md`. The lint also guards the architecture with
    `no-restricted-imports`: no `$app` / `$env` / `@sveltejs/kit` under
    `src/lib/server/{domain,access}` or a folder CLAUDE.md calls *pure*, no Svelte runtime
    (`svelte`, `svelte/*` but `svelte/easing`) in such a folder's plain `.ts` (its
    `*.svelte.ts` browser adapter may), and no `#lib/server/services` outside `src/routes/`
    and `src/hooks.server.ts` (§8.3). And it
    keeps the edge's boilerplate in one place: no hand-written `if (!locals.user) throw
    redirect(…)` (use `requireViewer` / `requireUser`, docs/dev/04 §4.4), no `new Date(` or
    `Date.now()` in a route module (`todayFor(clock)`, item 10), no local `key()` helper (`messageKey()` from
    `#lib/i18n/translate`). A file that breaks a boundary today is listed, with the reason,
    in the config's exception lists — shrink them, never grow them without a reason.
    Markdown is not formatted. The one-time reformat is listed in `.git-blame-ignore-revs`
    (`git config blame.ignoreRevsFile .git-blame-ignore-revs`).
19. **Security by default.** Least privilege, validate all external input, no secrets in
    code or logs, central access-control (§3.7) as the only authorization path.

## 8.3 Ports & Adapters (how DI and encapsulation coexist)

Dependency injection and encapsulation act on **different axes** and reinforce each other
when applied as Ports & Adapters. Misused DI (injecting raw infrastructure everywhere)
*does* break encapsulation — these rules prevent that.

- **Encapsulation** hides a unit's internal state/implementation (its own data stays
  private). **DI** only changes *how a unit obtains its collaborators* — it declares what
  it needs instead of constructing it. Injected collaborators are **not** the unit's
  private data, so encapsulation is untouched.
- **A global singleton (`import { db }`) is _hidden_ coupling, not encapsulation.** It only
  looks clean; the dependency is invisible and untestable. DI makes the same dependency
  **explicit and honest**.
- **The domain owns the interface (the _port_); infrastructure implements it (the
  _adapter_).** Inject the narrow port, never the concrete DB/SQL. The domain must never
  learn it is backed by SQLite.

Layering and single responsibility:

1. **Pure logic** (entities, value objects, rules) takes **no** dependencies — maximum
   encapsulation. Prefer pushing logic here (e.g. `access/visibility.ts`, relationship
   reciprocity, partial-date handling).
2. **Use-cases / services** depend on **ports** the domain defines
   (`ContactRepository`, `Clock`, `IdGenerator`), passed as an explicit `deps` argument.
   They never import a singleton or concrete infrastructure.
3. **Adapters** implement ports over real infrastructure (Drizzle/`bun:sqlite`, system
   clock, ULID).
4. **Composition root** — `src/lib/server/services/` — is the **only** place that
   constructs concretes and wires them into use-cases' `deps`. It builds one typed
   `AppServices` per process, grouped by bounded context, and `hooks.server.ts` **hands** it
   to the edge as `locals.services`: a route reads `locals.services.auth.sessionDeps` rather
   than pulling from a registry, so a test can hand it an `AppServices` over fakes. In a
   group, a repository the edge reads directly sits under its plural noun (`accounts`), a
   use-case's deps under its type's name (`sessionDeps: SessionDeps`). The command handler
   table (`lib/server/commands/handlers.ts`) constructs nothing: the `offline` group builds it
   over the other groups' deps (docs/dev/04 §4.11.2). Only edge
   code imports the module by value: the SvelteKit edge itself (`routes/`, `hooks.server.ts`).
   An action several pages share lives under `routes/(app)/_shared/` and takes the slices it
   reaches as arguments; anything else asks for a slice's type (`import type`) and is handed
   the deps (docs/dev/04 §4.3).

```ts
// domain/contacts/contact-repository.ts — the DOMAIN owns this port
export interface ContactRepository {
	save(contact: NewContact): Promise<ContactId>;
}

// domain/contacts/create-contact.ts — knows nothing about SQLite
export async function createContact(
	input: CreateContactInput,
	deps: { contacts: ContactRepository; clock: Clock; ids: IdGenerator }
): Promise<ContactId> { /* … */ }

// src/lib/server/services/people.ts (composition root) — the only place wiring concretes
export const createPeopleServices = ({ db, clock, ids }: PeopleWiring) => ({
	contactDeps: { contacts: drizzleContactRepo(db), clock, ids }
});

// src/routes/… (the edge) — is handed the wired graph, never builds one
const id = await createContact(input, locals.services.people.contactDeps);
```

**Rules of thumb:** inject DI **only** for side-effect collaborators (I/O, time,
randomness/ids), never for plain values; always inject **narrow, domain-owned ports**;
assemble concretes **only in the composition root**.

**A context reports, activity words.** A use-case that leaves a trail in the activity log does
not phrase it: it hands an `ActivityEvent` — what happened, as data — to the write it belongs
to (`deleteVisibleTo(viewer, id, audit)`), and the adapter turns it into the row with
`activityEntry` from `domain/activity/`, in the same transaction (docs/dev/04 ADR-120). A fake of
that port records the event, so a test asserts on what happened rather than on a sentence;
the sentence is `activity.test.ts`'s.

**Contexts depend one way.** The folders under `domain/` are bounded contexts, and an import
between two of them — `import type` included — runs in one direction only;
`src/lib/server/domain/context-cycles.test.ts` refuses a cycle. A context that reads another
asks for the narrow port that one exports (`ContactLookup` from `contacts`, not the
`ContactRepository`). Where the read context would have to import back, it declares the port it
needs itself and the other side's adapter fulfils it structurally: `contacts` reads the kinship
graph through its own `SurnameKinshipSource`, and unlinks a deleted person's photo files
through its own `PhotoFileCascade`, never through `relationships` or `media` (docs/dev/04 ADR-121).
A new column pointing at a person is one line in `domain/contacts/merge-plan.ts` — moved by a
merge, or left behind on purpose; `db/merge-plan-coverage.test.ts` fails until it is.

**Repositories write, read models list.** A repository is an aggregate's write side plus the
one-record reads its writes rest on (`insert`, `update…`, `findByIdVisibleTo`); what a screen
lists or counts is a **read model** port of its own, named `…Reads` (`ContactDirectoryReads`,
`ContactNameReads`, `PeopleStampReads`). A list a new screen needs widens a read model, never
the repository. Each port has **one adapter** (`db/*-repository.ts`, `db/*-reads.ts`): a
factory declared to return `A & B` is one object with two reasons to change, and
`src/lib/server/adapter-ports.test.ts` refuses it. A use-case asks for exactly the methods it
calls (`Pick<ContactDirectoryReads, 'listVisibleTo'>`), as its own field of `deps`.

## 8.4 The TDD loop in practice

```
1. Write a test naming the behavior            (red)
2. Run `bun test` — watch it fail for the right reason
3. Write the least code to pass                (green)
4. Refactor with the test as a safety net      (refactor)
5. Repeat
```

- **Unit tests** (the majority): pure domain logic in `src/lib/server/{domain,access}`,
  run with `bun test`, no I/O, dependencies faked.
- **Integration tests**: domain against a real in-memory SQLite to verify queries and
  constraints: `testDb()` (migrated, foreign keys on) and, where a use-case wants the whole
  configuration, `testConfig(overrides)`, both in `src/lib/server/testing/`; a new test uses them rather than building either by hand.
- **End-to-end** (Playwright): browser flows for user-facing features, in `e2e/*.spec.ts`,
  run with `bun run test:e2e` against the production build under Bun (not the dev server).

**A changed line is run by a unit test.** The `verify` job of a pull request runs the unit tests
with coverage, and `scripts/changed-coverage.ts` (rules in `src/lib/changed-coverage.ts`) fails
it for a source line the branch wrote that no unit test ran. Locally: `bun run test:coverage`,
then `bun run coverage:changed` (against `origin/main`; uncommitted and untracked files count).
On a push `verify` checks out the pushed commit alone: that step is skipped there, and fetching
every branch would only spend the job's ten minutes.

- **Source** is what the test-first order (§8.10) calls source. A `.svelte` component is not
  judged: the e2e suite drives those.
- **Thin edges** (`src/routes/`, `src/hooks*.ts`, the `*.svelte.ts` adapters, the graph renderer
  `src/lib/graph/cytoscape/`, `src/service-worker/`) are judged once a unit test loads the file; until then §8.5 and the
  e2e suite cover them. Any other source file no test loads fails, unless it holds only types.
- **A line that cannot run under Bun** carries `// untested: <reason>`, at its end or above it;
  the mark reaches down to the next blank line or line a test runs, whichever comes first. A mark
  without a reason does not count.
- A line that ran is not yet a line that is asserted: whether the test could fail stays the
  review's question.

Test files are `*.test.ts`, colocated with the code under test (hence `bun test src`, which
keeps the Playwright specs out of Bun's runner).

**Shared test support** lives in `src/lib/server/domain/testing/`: `fixedClock(now)` (stands
still until the test calls `advance`), `sequentialIds(...first)`, one in-memory fake per
read-model port (`inMemoryContactDirectory`, `inMemoryCircleMemberships`, `inMemoryTagLists`,
`inMemoryGalleryPhotos`, `inMemoryKinshipGraph`, `inMemoryRelationshipTies`, … over
`somebody(id, name, fields)`, `membership(circleId, contactId, fields)`, `someTag(id, name,
fields)`, `someGalleryPhoto(id, fields)` or `someTie(id, otherContactId, fields)` rows) and
`contactRepositoryWith({...})` / `circleRepositoryWith` / `photoRepositoryWith` /
`relationshipRepositoryWith`,
which answer with the methods a test hands them and fail loud on any other, and for the
dispatcher `inMemoryReceipts()` and `commandDepsWith({ 'moment.capture': … })` (a command whose
handler the test did not name fails loud). Reach for these before writing a fake. A fake models no visibility — the people it
holds are the ones the viewer may see; the adapter's scoping is covered against SQLite. Two
kinds of fake stay in their test: one that **records the calls** it receives to assert on them
(that is the behaviour under test), and one whose answers follow the test's own writes or
visibility rules. Only `*.test.ts` files import the folder (`testing.test.ts` holds that), so
Vite never reaches it and it is not built.

`bun run test:e2e` (`e2e/run.sh`) builds the app, starts it on `127.0.0.1:4173` against a
**fresh** `./data/e2e` database with `SEED_DEMO=true`, and drives it from the pinned
`mcr.microsoft.com/playwright` image with `--network host`, so the browser build and `TZ` are
pinned regardless of host. The image tag must match the `@playwright/test` version in `package.json`
(`src/playwright-version.test.ts`).

A `setup` project signs in through the one-click demo button once and stores the session; every
other spec starts from it, which is a page load and a form post saved per test (`signIn()` in
`e2e/app.ts` falls back to the button when `--grep` filtered the setup project out). All specs
in one run share one database, so they run serially and **must not depend on each other's
data or order** — a case brings the people it needs (`seedHousehold`, `addPerson`) and a file that
cannot be run alone is a bug. CI splits the suite across several runners
(`bunx playwright test --shard`; the shard count lives in `.github/workflows/ci.yml`), each with its own freshly seeded server.
A shard that hangs ends red inside Playwright (`--global-timeout` in `ci.yml`, below the job's
limit): `e2e/running-test-reporter.ts` names the test that was running and its open step, and a
red shard uploads `test-results` as an artifact. A test cut off that way leaves its raw trace
under `.playwright-artifacts-*/traces`, not a `trace.zip`. A runner that stops answering would
still leave no log. That is the suspected, unproven reading of the one run seen so far: its job
ended five minutes past its limit with the test step never closed.
`test.describe.configure({ mode: 'serial' })` stays only where a case reads what the one before it
wrote *by design* (an import after its export, a rename after its add), with the reason in the header.

**Seed the setting, drive the step.** A case that needs a household's worth of people and
links before its first assertion brings them in through the archive restore (`seedHousehold`
in `e2e/seed.ts`, one request) rather than through the forms, which cost a page load and a
post per person and per link. The forms are covered where they are the subject; the step the
case is about is always driven through the UI.

**Assert what must still be there before asserting what is gone.** `toHaveCount(0)` is
satisfied on its first poll, so on its own it passes against a screen that has not rendered
yet — a helper returns as soon as its heading is up, and the element under test can still be
missing at that instant. Name a neighbour that must be present and assert it first: that wait
is what makes the screen the settled one, and a `data-testid` on the container keeps the
reading inside the element that owns the claim. Without that pair a case passes together with
its own inverse and says nothing, which is how one came to be withdrawn.
`e2e/tags.spec.ts` is the worked example.

**Every spec says what it drives.** Above its first case, a `*.spec.ts` under `e2e/` names in a
comment a section (`§2.9.1`) or a Markdown file under `docs/dev/` or `docs/user/`;
`src/lib/spec-coverage.test.ts` fails `bun run test` for one that does not. The test reads the
header only for the reference being there, not for whether it fits every case below it.

**Where the specs are owed.** `scripts/spec-coverage.sh` lists — report-only, never a CI gate —
every numbered `docs/dev/features` subsection (a `###` or `####` heading) that no e2e header
cites and that does not say its behaviour is unit-covered; a header that cites a numbered part
counts for the heading above it, and a range (`§2.9.2–4`, `§2.2.1–2.2.3`) for every section
between its ends. A gap is a section to read: add the e2e once the owner signs it off, or write
an emphasised `*unit*` in the section when the unit layer is the right one (the bare word, as in
"not unit-tested", does not count). An owed e2e is recorded in `docs/dev/e2e-debt.md` (ADR-147).

Two tiny servers run beside the app. The first is `e2e/release-feed-stub.ts`, the stand-in for
GitHub's `releases/latest` that the About card reads (`UPDATE_CHECK=true` plus
`UPDATE_FEED_URL` in the `e2e:server` script). It exists so the card has a fixed release to
render instead of whatever is published today, and so the suite needs no network. The app and
both stubs are declared in `playwright.config.ts`, so CI starts them itself; `run.sh` starts
them on the host, because the container has no Bun. One feed means one release state per
run — the card's *current*, *unreachable* and *off* branches stay unit-covered only.

The second stands in for the identity provider: `e2e/oidc-stub.ts` serves discovery, an authorize
page that links one entry per identity in `e2e/oidc.ts`, the token endpoint (client secret and
PKCE checked) and the JWKS of a key made fresh on each start. The `e2e:server` script turns SSO
on against it beside the local sign-in, so the SSO sign-in (docs/dev/02 §2.1.2) runs end to end
in `e2e/sso.spec.ts`; the branches with SSO off stay unit-covered only.

### 8.4.1 Feature delivery loop (implement → verify → e2e)

Unit/integration tests stay **test-first** (§8.1). The **e2e** test is written **after the
change is confirmed working**, so it locks in behaviour we've actually agreed on rather than a
guess. Each user-facing change follows:

1. **Implement** the change with its unit/integration tests (test-first, `bun test` green).
2. **Hand off for manual verification** — the change is exercised in the running app (rebuild
   the container / drive the flow) and the outcome reported.
3. **On the user's OK, add the Playwright e2e** for that flow (`e2e/*.spec.ts`), then run it.
   The e2e goes into the **feature's own PR**, and that PR is merged only once it is in and
   green — the OK is not the go-ahead to merge, so the change and the spec that locks it in
   land together.

Don't write the e2e in step 1: an unverified e2e can encode a wrong expectation and pass, giving
false confidence. Steps 1–2 are never skipped; step 3 waits for sign-off. A step 3 still
waiting does not block the merge: it is one row in `docs/dev/e2e-debt.md` (PR, section, case
owed), signed off by the owner in batches. At 3 open debts the next UI PR is blocked until some
are signed off (ADR-147).

### 8.4.2 Determinism: a test may only fail for the behaviour

A test that can fail while the code is right is worse than no test: it teaches the team to
re-run instead of to read, and the day it catches something real nobody believes it. So a
test may not race — not in `bun test`, not in Playwright.

- **No sleeps, no fixed waits, no polling for an effect that only *probably* lands.**
  Playwright's web-first assertions (`await expect(locator)…`) retry until the deadline and
  are exactly right; `waitForTimeout` is a sleep wearing their clothes. In `bun test`, a
  bare `await` on something that dispatches work elsewhere is the same mistake.
- **The fix belongs in the production code, never in a longer wait.** If a test can only
  pass by waiting and hoping, the code is missing a seam: an injected `clock`, a completion
  signal, a settled state something can read. `src/lib/graph/cytoscape/motion.ts` is the
  worked example — it writes `data-layout="settled"` on the container when a layout stops,
  because the nodes' drawn positions mean nothing until then, and `settled()` in
  `e2e/graph-canvas.ts` waits on that attribute instead of guessing how long a layout takes.
- **A stubbed global is put back after each test** (`mockRestore` in `afterEach`; `mockReset`
  keeps the stub installed). `bun test` runs every file in one process, so a stub left behind
  fails whichever later file needs the real thing. For `globalThis.fetch` a preload
  (`src/lib/server/testing/fetch-guard-preload.ts`) fails the test that leaves it replaced.
- **A test asserting something did *not* happen needs a positive signal** — recorded calls,
  a settled state, a counter — or it is false-green by construction. §8.4's rule about
  asserting the neighbour before asserting the absence is this same rule on a screen.
- **Prove it can fail.** A test written against an already-working build has never been seen
  red. Break the behaviour it names — revert the fix, shift the value it renders — and watch
  that exact case go red and its neighbours stay green. A case that survives is not a test,
  whatever its name says. `e2e` rebuilds on every run, so a production-side edit is picked up.
- **Wait for what the next step needs, not for what came just before it.** A page on screen is
  not yet a page the worker keeps (`isKept` in `e2e/pwa-offline.spec.ts`), and a tap meant for
  a list waits for the list, not for the tab that opens it. A click that keeps reporting that
  something else "intercepts pointer events" may be the app's: Playwright scrolls its target
  into view first, as keyboard focus does, and the jump bar's links once scrolled the page out
  from under themselves that way (`docs/dev/design/screens/person.md`).
- **The service worker's claim can pass a page by.** `clients.claim()` misses a page still
  navigating, which then never hears `controllerchange`. A `pwa` spec calls
  `serviceWorkerControls` (`e2e/app.ts`), which reloads such a page, so it is called before any
  state a reload would lose.
- **`context.setOffline` is not one switch.** Playwright lifts (and sets) it on the pages first
  and on the service worker after, so a page that hears `online` can have the worker probe a
  network it does not have yet — a race no phone has, where page and worker share one network.
  A `pwa` spec that comes back online uses `backOnline` in `e2e/pwa-offline.spec.ts`, which
  lets the page hear `online` only once both are back.
- **`page.route` does not stop a send already under way.** A request that started before the route
  was added goes through once the network is back, and one crossing a navigation can too. A spec
  that needs a kept entry to stay kept calls `shutStella` (`e2e/app.ts`) before it goes offline
  and `onlineWhileShut` before it leaves the page. With service workers blocked, a new save shows
  as kept only once its sending is over (`outbox.submit`), so seeing it is enough; an edit of a
  kept entry shows while it is still being sent, so it is awaited with `nextTurnedAway`. A worker
  that reports Stella unreachable makes a save `outbox.add`, which shows it at once too.

**Motion is waited on, never timed.** What opens or closes in place glides (docs/dev/05 §5.11), so
for a moment it is half there — and two alternatives crossing over each other are *both* there,
which a locator that finds one thing reports as an error rather than retrying. The suite
therefore runs with `prefers-reduced-motion: reduce` (`playwright.config.ts`), where every
disclosure switches at once. A spec about the motion itself opts back in
(`test.use({ contextOptions: { reducedMotion: 'no-preference' } })`) and waits on the end state — the box's
`data-motion="settled"`, the cursor where it lands, the element there or gone — never on 300 ms.

**The wall clock is a dependency like any other.** The suite fixes both clocks at one instant,
`FIXED_NOW` in `e2e/test.ts` (2050-06-15 12:00 UTC, mid-month, no leap day near). The server
starts at it through `STELLA_FIXED_NOW` in the `e2e:server` script (`clockFrom` in
`src/lib/server/clock.ts`, which `systemClock` is built with; the value only sets where the clock
starts, it keeps running so two writes never share a timestamp); the browser starts at it through
the `test` every spec imports from `e2e/test.ts` instead of `@playwright/test`
(`context.clock.install`). So "today" is a known day on both sides, a spec may name it (`FIXED_NOW.slice(0, 10)`)
and needs no `test.skip` for a leap day or the 1st, and nothing depends on when CI runs or whether
the run crosses midnight (it would take twelve hours). A spec that makes its own context
(`browser.newContext`) installs the clock there too, with `{ time: new Date(FIXED_NOW) }`; one that
has to freeze time calls `page.clock.pauseAt` and `runFor` on the page as before, and never
installs a second clock. A spec that must *build* a day still counts from the server's
(`serverToday` in `e2e/app.ts`) so the one clock in play is the app's.

**So is the running version.** `STELLA_FIXED_BUILD` in the `e2e:server` script names a file that stands in for the version and the release text while it exists (`src/lib/server/release/build.ts`); a spec writes it to update or roll back the server, and removes it after each test.

A case that needs another season starts from a second clock, not a moved one: a second app server (`e2e:server:christmas`, on 15 December 2050, port `E2E_CHRISTMAS_PORT`, its own database and media directory, running the build of the first) serves the `christmas` project, which runs the specs named `christmas-*.spec.ts` after its own sign-in. Its browser starts at the same instant through the `clockStart` option of `e2e/test.ts` (`CHRISTMAS_NOW`: the shifted `Date` uses it, and a spec that installs its own clock reads it and asserts it), so the two clocks of a spec never differ; the main suite stays on 15 June, and no endpoint moves a clock at run time.

A width check uses `e2e/width.ts` (`atPhoneLooks`, or `expectNoSidewaysScroll` for one look), never a loop of its own. It measures against
`documentElement.clientWidth`, because under mobile emulation `window.innerWidth` grows with the overflow.

### 8.4.3 The quick check (`bun run verify:changed`)

One command checks what the branch and the working tree changed since the merge base with
`origin/main`: formatting and lint of the changed files, the types of the whole project (`check` and
`types:ratchet`), the affected unit tests, the guard tests that read files, and the coverage of
changed lines. It takes half a minute on an idle
machine, up to one and a half on a busy one, and no network. Rules are in `src/lib/quick-check.ts` and `quick-check-lock.ts`, the
running of the tools in `scripts/quick-check.ts`.

- **Exit 0 is green** (or nothing changed), **1 red**, **2 not finished**: a tool crashed or gave no
  result, 240 seconds passed, there is no merge base, the code changed meanwhile, or another run is in
  the same checkout. Not finished is never green.
- **Green does not mean CI passes.** The line names what was not checked: the whole unit suite, e2e,
  `pr-check`, and workflow lint, image and dev smoke when their files changed. Affected tests are those that import a changed file (`bun test --changed`); a test that
  starts a program is run only if its own text shows that it reads files or starts processes.
- A deleted code file, a migration, `package.json`, the lockfile, a tsconfig, a test preload or a
  non-code file under `src/` runs the whole suite instead, since no import leads from it to its tests.
- On red it prints place, cause and the command that runs the one failure alone, cut to 40 lines; the
  full output is in the file it names. "Not in your diff" marks a failure that may have been there
  before: then end with `BLOCKED: red before my change` rather than repair foreign files.

**Tests first, then locked.** One author commits the tests, another makes them pass with
`STELLA_LOCK_FROM=<commit of the tests>` set. The check is then also red, in the working tree or in `HEAD`, for:

- a changed, deleted or renamed test that exists in that commit, and the same for what tests rest on
  (`testing/` folders, fixtures, preloads, files named `test-*`, `fake-*` or `*-testing`, `e2e/`, the check's own code), and a new file
  that an import could find instead of such support (`clock.tsx` beside `clock.ts`);
- any change to a rule file: the ESLint, Prettier, Bun, TypeScript, Vite, Svelte and Playwright config, `package.yaml`, `.env.test`, `eslint-rules/`,
  `scripts/`, `.claude/`, `.github/`, the baselines, `.gitignore`, `.gitattributes`, `CLAUDE.md`, `AGENTS.md`
  (a config file also below a folder), and `package.json` but for its version and packages;
- an added `eslint-disable`, `/* eslint … */`, `prettier-ignore`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` or `// untested:`, and a
  skipped, focused or todo test.

New tests and new helpers stay allowed. So the author of the tests **commits the fakes and fixtures they need
with them**. Do not merge `main` while locked: it changes tests; lock again from the new commit
afterwards. A baseline that has to shrink cannot be updated under the lock: end with
`BLOCKED: baseline must shrink`, and the reviewer commits it.

**The one who starts the task runs the check a last time; this is mandatory**, whatever the worker
reports, and with the script of a clean checkout of the lock commit, from the worker's worktree:

```
git worktree add --detach ../stella-lock <commit> && (STELLA_LOCK_FROM=<commit> bun ../stella-lock/scripts/quick-check.ts; code=$?; git worktree remove ../stella-lock; exit $code)
```

It is for a POSIX shell; its exit code is that of the check.

The lock is a help against mistakes, **not a security boundary**. It does not see a weak assertion, a
new dependency, or code that recognises its test, and the tools still run from the worker's
`node_modules`. The reviewer checks the same rules on the diff.

### 8.4.4 No "done" without green (the Stop hook)

In Claude Code, `.claude/hooks/quick-check.ts` runs the quick check when an agent wants to stop, and keeps
it going with the failures while the check is red. Rules are in `src/lib/quick-check-hook.ts`.

| What it sees | What it does |
|---|---|
| The session changed no code: a question, a review, documents only, another branch checked out | nothing, no run |
| Exactly this state is known green, also from a run by hand | nothing, no run |
| The answer opens with `BLOCKED:`, or a line of its last paragraph does | lets it stop; the user is told that the code is not known to be green |
| A subagent or workflow still runs; or a shell command, once this state was found red | lets it wait, and says so |
| Red | keeps it going; the same state is not run again, but counts as an attempt |
| Red for the 5th time since the last green, or kept going 15 times in the session | asks for a last message `BLOCKED: quick check red after … attempts, the work goes to Claude`, then always lets it stop |
| Changed code in a worktree without `scripts/quick-check.ts`, such as an older branch | tells the user "NOT CHECKED"; from such a worktree the project is judged too, and its red keeps it going |
| The check crashed | keeps it going once; the next time it lets go with "NOT CHECKED" |
| The hook itself failed | tells the agent once in a session, then only the user |

- **"Changed code"** is uncommitted code that differs from the start of the session, or a commit, amend,
  cherry-pick, rebase, revert or `am` since then. Documents do not count, unless the tests are locked.
  In a worktree other than the one the session began in, it is what was written or committed since then;
  a file deleted there counts always.
- **"Exactly this state"** is the changed files, the merge base, the installed packages and, under the lock, the
  locked commit and what `HEAD` holds. Files git ignores and an edit inside an installed package are not in it.
- The start and the attempts are in the git directory, the last green in that of the worktree (`stella-quick-check/`).
  Compacting or resuming a session keeps them; `/clear` begins a new one.
- An agent that was only to write the tests ends with `BLOCKED: tests ready`. In a checkout shared
  with another session: `BLOCKED: not my change`.
- **Every `BLOCKED:` means "not green"** to whoever started the task.

**What it does not cover:** a session that edits a sibling worktree while it stands in another checkout;
subagents, whose work the session
that started them answers for; other tools, such as opencode, which have no such hook; an agent that ends with a false `BLOCKED:`; a
missing `bun`, which Claude Code only reports. So the last run of §8.4.3 stays mandatory.

## 8.5 What is and isn't unit-tested

- **Unit-tested (test-first, always):** access-control/visibility rules, session lifecycle
  logic, relationship reciprocity & guardrails, partial-date handling, OIDC claim→user
  mapping (group→role, allowlist), feed visibility filtering, input validation.
- **Thin edges (covered by integration/e2e, kept trivial):** SvelteKit `load`/actions,
  `hooks.server.ts`, adapter/config wiring, Svelte components’ markup. These contain no
  branching business logic worth unit-testing; if they grow logic, extract it into the
  domain layer and test it there.
- **Route edges with branching of their own** — the form read, each outcome or refusal turned
  into a status and a sentence, where a success redirects — earn a `bun test` suite beside the
  route, failure paths included (refused input, not found, not visible, each with its positive
  control), so a branch Playwright cannot reach is still pinned:
  - **Test the action as written** with `routeEvent({ services, form, params, user })` from
    `src/lib/server/testing/` and read the answer with `answerOf(...)` (`data`, `fail`,
    `redirect` or `error`). `services` holds only the slices the edge reads; any other fails
    loud. Fake the use-case's ports, not the use-case: the fake throws the domain's refusal,
    the test pins what the edge says to it.
  - **Extract to a colocated plain module** (`home-view.ts`, `person-view.ts`,
    `immich-form.ts`) a decision with no SvelteKit in it that is more than a line — a form
    reader, what the address names — and anything that would read the clock, so its test
    stays off the wall clock (§8.4.2). The action keeps calling it.
  - `src/lib/server/testing/` speaks SvelteKit, so it sits apart from `domain/testing/`; the
    same guard keeps both out of the build.

## 8.6 Naming & structure conventions

- Files: `kebab-case.ts`. Types/classes: `PascalCase`. Functions/vars: `camelCase`.
  Constants: `UPPER_SNAKE_CASE` only for true compile-time constants.
- One primary concept per file; keep files small.
- Domain modules expose intention-revealing functions; keep DB/row shapes internal and map
  to domain types at the boundary.
- Errors: throw typed `Error` subclasses with actionable messages; never expose secrets.

## 8.7 Definition of Done

A change is done when:

- The behavior was driven by tests and all tests pass (`bun test`).
- No test in the change leans on a sleep, a fixed wait or the calendar, and each one
  has been seen red for the right reason (§8.4.2).
- Types check (`bun run check`) and formatting/lint pass (`bun run lint`).
- Public surface is minimal and documented where non-obvious.
- Access control is enforced through the central layer for any new data access.
- Accessibility basics hold for any UI (keyboard, contrast, labels).
- **No English in the interface.** Every string a person reads goes through the message
  catalogue in both languages (docs/dev/02 §2.19): components call `t('…')` from `useI18n()`,
  routes call `say(locals, '…')`, and a domain refusal carries a `Phrase` instead of a
  sentence. `messages/de/*` is typed against `messages/en/*`, so a missing translation is a
  compile error rather than a screen half in English. The one exemption is the dev-only debug
  workbench (docs/dev/02 §2.19).
- Relevant docs (this suite) are updated if behavior or model changed.

### Adding a message

1. Add the key to the right area module in `src/lib/i18n/messages/en/`; a message that
   needs values is a function, so its parameters are checked at every call site.
2. Add the same key to `messages/de/` — the compiler insists.
3. A new area needs its module in both barrels (`messages/{en,de}/index.ts`); the parity
   spec in `messages/catalogs.test.ts` catches a barrel that forgot one.
4. Write a message as one whole sentence with parameters, never a fragment a component glues
   to a name (`'s Tagebuch`, a lower-case verb): word order, case and the second person
   (*Du schriebst*, not *Du schrieb*) differ by language. A part a component styles or links
   — a name, an icon — goes in as a slot (`Sentence.svelte`, `lib/i18n/slots.ts`) and comes
   back through a snippet; a German name that takes an `s` goes through `genitive()` or reads
   *Tagebuch von …*. `catalogs.test.ts` flags a bare suffix and a lower-case stream line.
5. Use it. The same spec fails on a key no source or spec file names, quoted or built from a
   template prefix (`pwa.install.byHand.${…}`), so copy leaves the catalogue with its caller.

## 8.8 Dependency policy

- **Exact, pinned versions only.** No `^` or `~` ranges in `package.json` — every
  dependency is a single fixed version.
- **One Bun version.** `packageManager` in `package.json` is the pin; CI reads it
  (`bun-version-file`), and the Dockerfile's `BUN_VERSION` and `@types/bun` repeat it —
  `src/bun-version.test.ts` fails when they drift. Bump all three in one commit.
- **Committed lockfile is authoritative.** `bun.lock` carries the exact resolved tree and
  per-package integrity hashes; it is always committed.
- **Enforced automatically:** `bunfig.toml` (`[install] exact = true`) and `.npmrc`
  (`save-exact=true`) make `bun add` write exact versions.
- **Reproducible installs:** CI and the Docker build use `bun install --frozen-lockfile`,
  which fails on any drift between `package.json` and `bun.lock`.
- **Adding a dependency is deliberate** (principle 7): prefer Bun/Web/standard-library
  APIs; weigh transitive cost before adding.
- **One dependency rule.** `.github/dependabot.yml` opens one grouped weekly PR each for
  GitHub Actions, the Dockerfile and the packages, for minor and patch updates only; the
  packages stay exact. There is no auto-merge workflow: these PRs take the same review gate
  as any other. A major update is not grouped: it arrives as its
  own PR, is not auto-merged and becomes its own narrow task. CI runs `bun audit` without
  blocking, so an advisory is visible but does not turn a PR red. A major that needs a
  migration is held back with an `ignore` entry there and an item in `TODO.md` until its own
  PR moves to it.
- **Workflows are linted and pinned.** `scripts/lint-workflows.sh` (actionlint + zizmor, both
  pinned by digest) runs in CI; every `uses:` names a full commit hash with the tag in a
  comment, which Dependabot keeps current.
- **Upgrades are intentional:** bump the exact version on purpose, run `bun test`, and
  commit the resulting `bun.lock` change in the same commit.

## 8.9 Commits & releases

- **Conventional Commits** for every commit message:
  `type(optional-scope): summary`. Common types: `feat`, `fix`, `docs`, `refactor`,
  `test`, `chore`, `build`, `ci`, `perf`, `revert`.
  - Breaking changes: add `!` after the type/scope (`feat!: …`) or a `BREAKING CHANGE:`
    footer.
  - Keep the summary imperative and lower-case; explain the _why_ in the body when useful.
  - Examples: `feat(contacts): add quick-add sheet`, `fix(auth): reject expired sessions`,
    `test(access): cover private-contact visibility`, `docs: expand the explorer spec`.
- **Automated releases with [release-please](https://github.com/googleapis/release-please).**
  It watches the default branch, opens/maintains a release PR that bumps the version in
  `package.json` and updates `CHANGELOG.md` from the commit history, and tags a release when
  that PR is merged. So the commit type drives the version bump:
  - `fix:` → patch, `feat:` → minor, breaking → major — pre-1.0 the config shifts the last two down
    (`feat:` → patch, breaking → minor); a minor step such as 0.1.0 is forced with a
    `Release-As: x.y.z` footer.
  - Non-release types (`docs`, `chore`, `test`, `ci`, …) still appear in the changelog
    where relevant but don't force a release on their own.
- **Practical rule:** write the commit type to match the change's user-facing impact — the
  changelog and version are generated from it, so an accurate type matters.
- **What people see of a release** is `whatsnew.md`, written in the PR that changes it and checked
  against the changelog ([09](09-whats-new.md)).
- Config lives in `release-please-config.json` + `.release-please-manifest.json`; the
  workflow is `.github/workflows/release-please.yml` (GitHub Actions).
- **The release PR gets a `ci` run at all** (with `FULL_AT_TURN` at `release` or `true` its
  first attempt runs only the quick jobs, see below), because release-please opens it with a
  GitHub App token (`actions/create-github-app-token`), built from the repository secrets
  `RELEASE_APP_ID` and `RELEASE_APP_PRIVATE_KEY`. Opened with the run's `GITHUB_TOKEN`
  instead, the PR is authored by `github-actions[bot]`, a `CONTRIBUTOR`: its run waits
  forever on "Approve and run" and is reported as a failure once the merge deletes the
  branch. There is no fallback: without the secrets the workflow fails loudly.
- **One check, `full set`, stands for the costly jobs.** The costly jobs of `ci.yml` are the
  eight `e2e` shards and `image`; everything else (`plan`, `verify`, `pr-check`) is quick. The
  `plan` job decides per run whether the costly jobs run (`scripts/ci-full.ts`; the quick jobs
  start at once and do not wait for it), and the `full set` job runs with `if: always()`, needs
  `plan`, `verify` and every costly job, and is green only when each costly job succeeded on
  this commit or the run's mode did not need them, **and** the quick jobs are green on this
  commit: in a pull request, `fanin/train` or `main` run that is `verify` of the same run, so
  `pr-check` must stay a required check under its own name. It derives that mode again from the
  run's own context rather than trusting `plan`, and a skipped, failed, cancelled or missing
  costly job, a `verify` that did not succeed or a `plan` that names another mode makes it red:
  GitHub counts a skipped job as passed, so `full set` never passes by a skip. The costly jobs
  are skipped only when `plan` said no (`costly` is `false`); a failed or timed-out `plan` leaves
  them running, and `full set` then judges the run as a full one. On `fanin/full`, where the quick jobs do not
  run, `full set` reads the newest `pull_request` run of the very same commit instead: it must
  be complete with `verify` and `pr-check` each a success; a missing, pending, skipped or
  unreadable one is red. On `fanin/train`, a commit no pull request run has seen, `verify` runs
  in the same run (`pr-check` judges a pull request's text and has none to judge there).
  The ruleset today requires `verify`, `image` and `e2e (1)` to `e2e (8)`; after this change
  merges, the orchestrator adds `full set` and `pr-check`. None of `verify`, `pr-check` and `full set` ever carries that name while skipped: `verify` is named `verify (not run here)` on a push to
  `fanin/full`, `pr-check` is named `pr-check (not run here)` outside a pull request run (a
  merge-turn push lands on a pull request head, where a skip under the required name would cover
  a red result), and a run cancelled before `plan` finished names its red summary
  `full set (cancelled before the plan)`, so it cannot cover the `full set` of another run on
  that commit. An automatic merge (a Dependabot pull request included) passes the same gate:
  its own run is an ordinary pull request run, and a merge-turn run of its commit counts only
  through this proof.
- **`FULL_AT_TURN`, the switch: three values.** The repository variable decides where the costly
  jobs of a pull request run:
  - *Unset, empty or any other value*: every run is full, release pull requests included, and
    each pull request run's `full set` is the check. This is the state this change merged in, so
    merging it changed nothing.
  - *`release`*: only a release pull request runs light (below); every other run is full.
  - *`true`*: an ordinary pull request run of this repository runs only the quick jobs, and its
    summary is named `full set (deferred to the merge turn)` and passes, so it can never stand in
    for `full set`. The costly jobs then run once per merge on a push to `fanin/full` (only the
    costly jobs, its quick jobs proven by the commit's pull request run) or `fanin/train` (every
    job), and that run's `full set` lands on the same commit. Release pull requests run light as
    with `release`.

  A pull request from a fork sees no variables, and `plan` also ignores the switch for one, so a
  fork always runs fully. Pushes to `fanin/full` and `fanin/train` run the same way whatever the
  switch says; nothing pushes there while it is unset. Each of the two refs keeps one run: a
  newer push cancels the older one, as on a pull request branch. Main keeps every run.

  **The order to switch it on**: (1) merge this workflow; (2) add `full set` and `pr-check` to
  the ruleset's required checks, next to `verify`; (3) only then set the variable. A skipped
  required check counts as passed, so a light run before step 2 could merge without the costly
  jobs.
- **A push to `main` does not test an already tested tree again.** Its `ci` run skips the `e2e`
  shards and `image` when one of two sources proves the tree (`scripts/ci-reuse.sh`), the pull
  request head first:
  - *The merged pull request's head*: exactly one pull request into `main` was merged as that
    commit; the commit's git tree equals the tree of that pull request's head; that head already
    held the merge commit's parent (a `pull_request` run tests the head merged with `main`, so a
    head that was behind proves nothing about its own tree); and the newest `ci.yml` run on that
    head that has a job named exactly `full set` — a `pull_request` run, or a push run on
    `fanin/full` or `fanin/train` — completed green with that job green. A newer run without
    a `full set` job is passed over only when it completed green with the job
    `full set (deferred to the merge turn)`; any other one (in progress, cancelled, red, or a
    green run from before `full set` existed) means a full run.
  - *The commit `fanin/train` points at*: its tree equals the pushed commit's tree, and its
    newest push run on `fanin/train` with a `full set` job completed green with that job green.
    A push run tests exactly that commit, so no merge base needs checking.

  `verify` always runs on main: it keeps one real check on every main commit and refreshes the
  caches later pull requests read (the browser cache too, which only a main run saves).
  Anything unproven, a red or pending run, a run from before `full set` existed, or an API error, is a full run; and the main run's
  own `full set` passes on a reuse only because `plan` recorded that verdict.
- **A release pull request runs its costly jobs only on request** while `FULL_AT_TURN` is
  `release` or `true`. release-please rewrites its pull request on every merge to `main`, and
  each rewrite used to run the whole set for nothing. A pull request counts as a release one only
  when its head branch is exactly `release-please--branches--main--components--stella` (the
  branch release-please opens for this single-package repository), in this repository, **and**
  it was opened by the release app, `polandy-release[bot]`; a fork, a branch merely named alike
  or another author is an ordinary pull request and runs fully. Its first `ci` attempt runs only
  the quick jobs, and its `full set` is red with the command that starts the full run:
  `gh run rerun <run id>`. That second attempt runs every job, and its `full set` decides.
  Re-running only the failed jobs re-runs `full set` alone, which stays red and names the same
  command. With `true` too, a release pull request is tested in its own run before it merges,
  not at the merge turn.

## 8.10 Working agreement

How a change travels from idea to `main`. The global rules (no direct commits to `main`, no
magic literals, no timing-based tests) apply on top of this.

- **One git worktree per feature**, beside the checkout (`../Stella-<slug>`) — never under
  `.claude/`, where Vite's build breaks — branched from `origin/main` → PR → green CI → **wait
  for the merge go-ahead**. Merge as a squash with a hand-written Conventional Commit subject;
  release-please derives the changelog from it.
- **At most two feature PRs open at once.** Parallel PRs touching the same screens collide
  (two migrations with one number, the same component edited twice), and every merge then
  costs a catch-up and a second review. Get one tested and merged before starting a third.
- **A feature PR is complete**: the domain/access change, the UI that exposes it, the matching
  `docs/` page and `using-stella.md` when a user can see it. Never "UI in a follow-up", never
  "docs later".
- **Run `/pr-review` on your own PR before asking for the go-ahead** — every PR that touches
  code, and its verdict comment is the evidence it happened. The skill forks a fresh agent
  (`context: fork`) that never saw the author's conversation: the author calls it, never
  reviews inline. A missing verdict is a blocker,
  not a formality. Its depth follows the PR's risk (the skill's *Depth* section): a full review
  for schema, access, offline-command or new-screen changes, a light one otherwise. A PR that
  touches only `docs/`, `.claude/` or `*.md` files needs no review — the owner reads it.
- **Agents**: implementation goes to the `stella-implementer` agent, reviews to
  `stella-reviewer` (`.claude/agents/`), which carry these rules so a brief only states scope,
  tier and decisions. Agents read doc *sections*, not whole docs; never run the whole
  `bun run test:e2e` (CI does, on every push or at the merge turn, §8.9) — but a PR that adds or edits an
  `e2e/*.spec.ts` runs that spec alone locally (`./e2e/run.sh e2e/<spec>.spec.ts`), plus the
  specs `.claude/skills/feature-review/affected-specs.sh` lists, and pushes once they are green,
  so a fresh spec does not cost a CI round-trip to find out whether it works; and read a red run with `scripts/ci-failures.sh <PR>` before reaching for
  the full log.
- **The PR's title, body, decisions and test-first order are checked before review.** `scripts/pr-check.sh [<pr>]` (rules in
  `src/lib/pr-check.ts`) runs as the `pr-check` CI job and by hand: the title is a Conventional
  Commit with a lower-case summary, the body is not empty, every repo file the body names in
  backticks (under `src/`, `docs/`, `e2e/`, `scripts/`, `drizzle/`, …; code fences at any indent, globs and placeholders
  are skipped; a line opening with an inline triple-backtick span is not a fence) exists at the PR head or is a path the PR changes (both sides of a rename), no commit or body carries a
  `Co-Authored-By` or "Generated with" line, and a PR that changes UI paths (`*.svelte`,
  `src/app.css`, `src/lib/design/`) has a "How to test by hand" section plus a screenshot (an image
  linked by an `http(s)` URL, so a placeholder or relative path does not count, or an htmlpreview link) in the body or a comment. A
  `feat` PR changes `whatsnew.md` or says `Whats-New: none (<reason>)` on a line of its body, and the
  [whatsnew check](09-whats-new.md) runs on the checked-out tree against the PR's base. The **test-first order** (§8.4) of a `feat` or `fix`
  is checked from the branch's commits, merges left out: where the branch changes a unit test
  (`*.test.ts` under `src/` or `eslint-rules/`), the first change to source must come in a later
  commit than the first change to a test. Source is `src/**/*.ts` and the lint rules, without
  tests, `testing/` helpers, message catalogues and `*.d.ts`. A commit typed `refactor` or `style`
  is left out on both sides, test and source; deletions and unchanged renames do not count. A
  branch that breaks the order is rebased so the test commit comes first; there is no waiver.
  Without a PR it judges the branch's commits, so run it
  before opening one. Editing the title or body re-runs the job; a screenshot comment
  posted afterwards needs a push or an edit of the body to be seen.
- **A decision taken without the owner is in the spec.** A body section `## Decisions (self)`
  holds one list item or paragraph per decision (`None.` when there is none), and `pr-check`
  fails each that neither says `no spec impact: <reason>` nor names a `docs/…md` path the PR
  changes, as a link or as plain text. An `#anchor` on the path, or a `§n.n` in the item that
  is a heading of that document, narrows it to that section: a change elsewhere in the file does
  not count. With several paths one changed is enough. It does not judge whether the changed
  text states the decision, or whether a decision is missing from the list; the review does.
- **A PR carries its screenshots on an assets branch**, never in its own commits: (1) take the
  pictures at 412 px, light and dark, from the finished build (`shot-light.png`,
  `shot-dark.png` are the usual names); (2) push them as one parentless commit
  (`assets: images of PR #<n>`) to the branch `assets/pr-<n>-<slug>` and keep that branch —
  `fanin_pr_images` does this for a worker without a browser upload; (3) link them in the PR
  body as images through `raw.githubusercontent.com` with the full sha of that commit. The PR
  head stays untouched, so no extra CI run and no stale review, and the links survive a rebase
  and the deletion of the feature branch. Pictures show demo data only, and are taken last,
  after the review findings are fixed, or taken again.
- **Model by tier.** The implementer inherits its model; the orchestrator picks it per brief
  with the Agent tool's `model` parameter, using the review's tiers: `opus` for **Full** (a
  schema or `drizzle/` change, access or visibility rules, the offline command path, a new
  dependency, a new screen), `sonnet` for **Light** (copy, styling, a contained component or
  pure-module change, docs). The brief names the tier. An orchestrator session that only
  delegates and relays runs on Sonnet too.
- **Session budget.** One session per PR or backlog row; `/clear` or a new session between
  tasks. A subagent past ~120k of context or ~150 turns stops, writes a hand-off (branch, done,
  open, the next command) and returns; the orchestrator starts a fresh agent with it rather than
  continuing the old one, and relays an agent's report instead of re-reading the diff it
  reviewed. Change an existing file with `Edit`; `Write` is for new files only — never a heredoc
  or script that rewrites a whole file.
- **A UI change ships a running Playwright case**, added after the owner's OK (§8.4.1). It
  asserts what is *rendered*, never only the URL, and never waits on a timeout: if nothing
  observable exists to wait on, that absence is the defect — give the production code a signal.
- **English throughout** — specs, code comments, commit messages and PR text. A request made in
  German is *translated*, never pasted in as a quote. German is fine only as **content**: UI copy
  being specified, sample and seed data.

## 8.11 Migrations

Every new migration is generated with a name that says what it does —
`bunx drizzle-kit generate --name <what_it_does>` (e.g. `0024_gift.sql`) — because the
`drizzle/` folder is read as the schema's history, and drizzle-kit's random names
(`0000_conscious_scream.sql` … `0019_volatile_wild_pack.sql`) say nothing; those twenty keep
their names, since renaming a migration breaks the journal that records it as applied.

A migration that only puts data right has no schema change to generate from:
`bunx drizzle-kit generate --custom --name <what_it_does>` gives it an empty file with its
journal entry. Its test runs the migrator up to the step before it, writes the rows the old
code could leave, then migrates the rest — `db/symmetric-link-order-migration.test.ts`.

The app and every test migrate through `migrate` in `src/lib/server/db/migrate.ts`, never
Drizzle's own: it turns `legacy_alter_table` off first. The SQLite macOS ships (which Bun uses
there) starts with it on, and then refuses to rename a rebuilt table whose CHECK names itself.

## 8.12 Queued command payloads only grow

A phone may hold a command for days and send it to a newer Stella, so the payload schemas in
`src/lib/commands/` change **additively only**: a new field is optional or has a default, a
field is never renamed, retyped, narrowed or removed, and a command type is never dropped
(`relationship.add` stays beside `relationship.addMany`). A change that cannot be additive
raises `COMMAND_SCHEMA_VERSION` (`src/lib/commands/commands.ts`) and, in the same change:

- adds a pure migration from the previous version to `MIGRATIONS` in
  `src/lib/pwa/outbox-schema.ts`, which the outbox store runs on every read;
- checks in the queue the previous release leaves on a device as
  `src/lib/pwa/fixtures/outbox-v<N-1>.json` and lists it in `outbox-fixtures.ts`.

The tests then hold it: every version below the current one has a migration and a fixture
(`outbox-schema.test.ts`), and every fixture, migrated, reads as queueable commands on the
server (`server/commands/parse.test.ts`). Each batch carries the version; a server older than
the phone answers `409 schemaAhead` and the phone keeps the batch, and an item a newer build
wrote is kept on the device but not sent.
