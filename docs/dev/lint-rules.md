# Lint rules — what each custom message means

Every custom ESLint message (in `eslint.config.js` and `eslint-rules/`) has one line of three
parts: what is wrong, the fix ("use … instead"), and a pointer to its entry here
(`docs/dev/lint-rules.md#anchor`). `eslint-rules/lint-messages.test.ts` fails a message that lacks the
"use … instead" part or a pointer to an entry below. Guidelines: `08-coding-guidelines.md` §8.2, §8.3.

## Framework imports

Why: domain, access and the pure folders run without SvelteKit (§8.3).
Bad: `import { env } from '$env/dynamic/private'` in `src/lib/server/domain/`.
Good: take the value as a `deps` argument; read `$env`/`$app` only in routes, hooks and adapters.

## Svelte runtime in pure code

Why: a unit test of pure logic runs without Svelte's runtime; only `svelte/easing` is allowed.
Bad: `import { tick } from 'svelte'` in a pure folder's `.ts`.
Good: move it into the `*.svelte.ts` browser adapter beside the pure module.

## Services imports

Why: only the composition root's callers wire concretes (§8.3).
Bad: `import { services } from '#lib/server/services'` in a use-case.
Good: `function doIt(deps: Deps)`; routes and `hooks.server.ts` pass `locals.services`.

## Catching dispatchCommand

Why: a refusal is already an outcome; anything thrown must reach `handleError` (§8.2 item 11).
Bad: `dispatchCommand(c).catch(() => form message)`.
Good: `const outcome = await dispatchCommand(c)` and branch on it.

## Hand-written login redirect

Why: one shared home keeps status, path and household right (04 §4.4).
Bad: `if (!locals.user) throw redirect(303, '/login')`.
Good: `requireViewer(locals)` / `requireUser(locals)` from `#lib/server/auth/guards`.

## Wall-clock at the edge

Why: a wall-clock read disagrees with the injected `clock` (§8.2 item 10).
Bad: `new Date()`, `Date.now()` in `src/routes/**/*.ts`.
Good: `todayFor(systemClock)` from `#lib/dates/today`, or `clock.now()`.

## Local key helper

Why: one `messageKey()` builds translation keys.
Bad: `function key(...) { … }` in a route.
Good: `messageKey()` from `#lib/i18n/translate`.

## Wall-clock in the browser

Why: the browser clock is `deviceClock`, so tests and commands agree on time (§8.2 item 10).
Bad: `Date.now()` in a `.svelte` file or `.svelte.ts`.
Good: `deviceClock.now()` from `#lib/dates/device-clock.svelte`; `issueCommand()` stamps a command.

## Kit enhance

Why: Kit 3's `enhance` navigates to the action's URL; the wrapper keeps the answer on the page.
Bad: `import { enhance } from '$app/forms'`.
Good: `import { enhance } from '#lib/forms/enhance.js'`.

## Block comments

Why: a comment is a short `//` line that says why (§8.2).
Bad: `/* why */`.
Good: `// why`. JSDoc (`/** */`) and tool directives stay.

## Long comments

Why: rationale beyond one short line belongs in the docs (§8.2).
Bad: a `//` line over 200 characters.
Good: a shorter line, with the detail moved into the matching doc.

## Double type assertions

Why: `as unknown as T` and `as any as T` switch the compiler off for that value; a wrong type then reaches runtime unseen (§8.2).
Bad: `const row = value as unknown as Row`.
Good: a type guard or a Valibot parse, or fix the declared type. An error; the files that predate it are in `eslint-rules/cast-baseline.json`, which only shrinks.

## Type assertions

Why: a plain `as T` overrides the compiler too, and review cannot see why it is safe (§8.2).
Bad: `const id = params.id as string`.
Good: narrow instead (`if (!params.id) error(404)`), or state the reason on the same line: `params.id as string; // cast: the route matches [id]`.
`as const` and tests are exempt. A warning in `src/`; existing ones are counted per file in `eslint-rules/cast-baseline.json`.
`src/type-assertions.test.ts` fails when a file has more flagged casts than recorded, and when it has fewer
(run `bun run casts:baseline` and commit); its fixed bound only goes down.

## Magic strings

Why: a literal compared against, or repeated across files, is a name the code forgot; a typo in one copy compiles and fails at runtime (§8.6, §8.10).
Bad: `if (kind === 'birthday')`, or `'stella-locale'` written in two modules.
Good: `export const LOCALE_COOKIE = 'stella-locale'` (or `export const KINDS = ['birthday', …] as const`) in the module that owns the concept, imported where it is used.
Flagged: a string compared with `===`/`!==`/`==`/`!=` or used as a `case` label, and a string of three or more characters that appears in another file under `src/`.
Exempt: tests and `testing/` helpers, the i18n catalogues and translation calls (`t`, `say`, `phrase`, `messageKey`), import paths, object keys (`{ 'a': … }`, `o['a']`, `'a' in o`), literal types, CSS classes in a template `class` attribute or `class:` directive, `as const` and exported `const` definitions, `''` and `typeof` comparisons.
The rule indexes `src/` once per ESLint run, so an editor's long-lived ESLint server sees other files as they were at its start.
A warning for now; cleanup tasks raise it to an error.

## Unknown in exported signatures

Why: `unknown` in an exported parameter or return type pushes the type check onto every caller and invites casts (§8.2).
Bad: `export const load = (raw: unknown): unknown => …`.
Good: a concrete type, a generic (`<T>(x: T): T`), or a parse function at the boundary that turns raw input into a typed value once.
Exempt: type guards and assertion functions (`x is T`, `asserts x is T`), functions named `parse*`, `validate*`, `safeParse*`, `decode*`, `deserialize*`, `coerce*`, `normalize*` or `sanitize*` (they take raw input by design), tests and `testing/` helpers; a `catch` clause is not a signature.
Not seen: `export { f }` re-exports and exported class methods.
A warning, never an error; 50 findings in 39 files when it was added.
