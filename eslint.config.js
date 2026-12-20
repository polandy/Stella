import { readFileSync } from 'node:fs';
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';
import commentStyle from './eslint-rules/comment-style.js';
import magicStrings from './eslint-rules/magic-strings.js';
import typeAssertions from './eslint-rules/type-assertions.js';
import unknownSignatures from './eslint-rules/unknown-signatures.js';

// The framework's own modules. Business logic is plain TypeScript (docs/dev/08 §8.3), so these
// may only be imported at the edges: routes, hooks and the browser adapters.
const frameworkImports = [
	{
		group: ['$app', '$app/*', '$env', '$env/*', '@sveltejs/kit', '@sveltejs/kit/*'],
		message:
			'Framework-agnostic code must not import SvelteKit: use a plain `deps` argument instead and import it only in routes/hooks (docs/dev/lint-rules.md#framework-imports).'
	}
];

// A pure module's plain `.ts` also leaves Svelte's runtime to its `*.svelte.ts` adapter, so a
// unit test runs without it. Easing curves are plain functions of a number, so they may stay.
const pureImports = [
	...frameworkImports,
	{
		regex: '^svelte(/(?!easing$).*)?$',
		message:
			'Pure logic must not import the Svelte runtime: use the *.svelte.ts browser adapter beside it instead (docs/dev/lint-rules.md#svelte-runtime-in-pure-code).'
	}
];

// Only the edge may import `services/` (docs/dev/08 §8.3), any module inside it; `import type`
// stays open for narrow deps. `boundary.test.ts` checks the same with exact relative paths.
const servicesImports = [
	{
		regex: '^(#lib/server/|(\\.{1,2}/)+([\\w-]+/)*)services(/.*)?$',
		allowTypeImports: true,
		message:
			'Only routes and hooks.server.ts import services: use a `deps` argument instead (docs/dev/lint-rules.md#services-imports).'
	}
];

// Folders CLAUDE.md calls pure, plus the domain and the access layer.
const frameworkFreeFolders = [
	'src/lib/server/domain/**',
	'src/lib/server/access/**',
	'src/lib/suggestions/**',
	'src/lib/sync/**',
	'src/lib/ui/**',
	'src/lib/people/**',
	'src/lib/gifts/**',
	'src/lib/when/**',
	'src/lib/todos/**',
	'src/lib/plans/**',
	'src/lib/surprise/**',
	'src/lib/links/**',
	'src/lib/memories/**',
	'src/lib/calendar/**',
	'src/lib/import-match/**',
	'src/lib/surnames/**',
	'src/lib/motion/**',
	'src/lib/stream/**',
	'src/lib/hashtags/**',
	'src/lib/share/**',
	'src/lib/pwa/**',
	'src/lib/privacy/**',
	'src/lib/commands/**',
	'src/lib/immich/**',
	'src/lib/kinship/**',
	'src/lib/assistant/**',
	'src/lib/search/**',
	'src/lib/graph/model/**',
	'src/lib/graph/layout/**',
	'src/lib/graph/explorer-look.ts',
	'src/lib/graph/explorer-state.ts',
	'src/lib/graph/keyboard.ts',
	'src/lib/graph/phone-map.ts',
	'src/lib/graph/view-follow.ts'
];

// Files under a guarded folder that need one framework import by design; new ones belong in a
// browser adapter, not on this list.
const frameworkExceptions = [
	// Type-only `SubmitFunction` imports: the enhance callbacks these modules build.
	'src/lib/sync/pending.ts',
	'src/lib/sync/pending.test.ts',
	'src/lib/surnames/held-names.svelte.ts',
	'src/lib/pwa/keepable.ts',
	// Browser adapters beside the pure policy (CLAUDE.md): they read `browser` from $app.
	'src/lib/pwa/install.svelte.ts',
	'src/lib/pwa/reachability.svelte.ts',
	'src/lib/privacy/device-unlock.svelte.ts'
];

// Files already past the size at which a module is worth splitting, in `long-files.json`;
// `src/long-files.test.ts` keeps the list honest and its bound only shrinks.
/** @type {{ files: string[] }} */
const longFiles = JSON.parse(readFileSync(new URL('./long-files.json', import.meta.url), 'utf8'));
const longFileExceptions = longFiles.files.map((file) =>
	file.replaceAll('[', '\\[').replaceAll(']', '\\]')
);

// Files whose comments predate the comment-style rule, in `comment-style-files.json`;
// `src/comment-style.test.ts` keeps the list honest and its bound only shrinks.
/** @type {{ files: string[] }} */
const commentStyleFiles = JSON.parse(
	readFileSync(new URL('./comment-style-files.json', import.meta.url), 'utf8')
);
const commentStyleExceptions = commentStyleFiles.files.map((file) =>
	file.replaceAll('[', '\\[').replaceAll(']', '\\]').replaceAll('(', '\\(').replaceAll(')', '\\)')
);

// Files with chained assertions that predate the rule, in `eslint-rules/cast-baseline.json`;
// `src/type-assertions.test.ts` keeps the counts honest and their bound only shrinks.
/** @type {{ double: Record<string, number> }} */
const castBaseline = JSON.parse(
	readFileSync(new URL('./eslint-rules/cast-baseline.json', import.meta.url), 'utf8')
);
const doubleCastExceptions = Object.keys(castBaseline.double).map((file) =>
	file.replaceAll('[', '\\[').replaceAll(']', '\\]').replaceAll('(', '\\(').replaceAll(')', '\\)')
);

// A command's refusal is already an answer; anything it throws is ours, and must reach
// `handleError` to be logged rather than turn into a form message (docs/dev/04 §4.4).
const failLoudSyntax = [
	{
		selector:
			"CallExpression[callee.property.name='catch'][callee.object.callee.name='dispatchCommand']",
		message:
			'Do not catch dispatchCommand: use its returned outcome for refusals and let everything else reach handleError instead (docs/dev/lint-rules.md#catching-dispatchcommand).'
	}
];

// Edge boilerplate that has one shared home (docs/dev/04 §4.4). A copy is a place to get the
// status, the path or the household wrong, and a wall-clock read disagrees with the `clock`.
const edgeBoilerplateSyntax = [
	{
		selector:
			"IfStatement[test.operator='!'][test.argument.object.name='locals'][test.argument.property.name='user'] > ThrowStatement.consequent > CallExpression.argument[callee.name='redirect']",
		message:
			'Hand-written login redirect: use requireViewer(locals) / requireUser(locals) from #lib/server/auth/guards instead (docs/dev/lint-rules.md#hand-written-login-redirect).'
	},
	{
		selector:
			"NewExpression[callee.name='Date'], CallExpression[callee.object.name='Date'][callee.property.name='now']",
		message:
			'Wall-clock read at the edge: use todayFor(systemClock) from #lib/dates/today or clock.now() instead (docs/dev/lint-rules.md#wall-clock-at-the-edge).'
	},
	{
		selector:
			"FunctionDeclaration[id.name='key'], VariableDeclarator[id.name='key'][init.type=/FunctionExpression$/]",
		message:
			'Local key() helper: use messageKey() from #lib/i18n/translate instead (docs/dev/lint-rules.md#local-key-helper).'
	}
];

// Server-side edge code: route modules, including the actions several pages share under
// `routes/(app)/_shared/` — not components, which run in the browser too.
const edgeFiles = ['src/routes/**/*.ts'];

export default ts.config(
	{
		ignores: ['build/', '.svelte-kit/', 'data/', 'drizzle/', 'test-results/', 'playwright-report/']
	},
	js.configs.recommended,
	...ts.configs.recommended,
	...svelte.configs.recommended,
	prettier,
	...svelte.configs.prettier,
	{
		languageOptions: {
			globals: { ...globals.browser, ...globals.node, Bun: 'readonly' }
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: { extraFileExtensions: ['.svelte'], parser: ts.parser }
		}
	},
	{
		rules: {
			// TypeScript already reports undefined names, and knows the ambient types ESLint does not.
			'no-undef': 'off',
			'@typescript-eslint/no-unused-vars': [
				'error',
				{ argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }
			],
			// `interface Note extends NewNote {}` names a stored shape on purpose.
			'@typescript-eslint/no-empty-object-type': [
				'error',
				{ allowInterfaces: 'with-single-extends' }
			],
			// The control characters in our patterns are deliberate: separators and sanitisers.
			'no-control-regex': 'off',
			// A bare `<button>` submits; a reusable one changes behaviour the day a caller wraps
			// it in a form, so every button says which it is.
			'svelte/button-has-type': 'error',

			// Off below: each would ask for a non-mechanical sweep, a decision of its own.
			// Links are plain hrefs; `resolve()` everywhere is a migration, not a lint fix.
			'svelte/no-navigation-without-resolve': 'off',
			// svelte-check is the authority on which compiler warnings a `svelte-ignore` silences.
			'svelte/no-unused-svelte-ignore': 'off',
			// Local, non-reactive Maps/Sets/Dates inside components are common and correct here.
			'svelte/prefer-svelte-reactivity': 'off',
			// The only `{@html}` is note bodies rendered by markdown-it with `html: false`.
			'svelte/no-at-html-tags': 'off',
			// Choosing a key changes how a list re-renders; that is a per-list decision.
			'svelte/require-each-key': 'off',
			'svelte/prefer-writable-derived': 'off',
			// `{' '}` and friends keep inline spacing explicit in the markup.
			'svelte/no-useless-mustaches': 'off'
		}
	},
	{
		// Tests may catch it: they assert what it throws.
		files: ['src/**'],
		ignores: ['**/*.test.ts'],
		rules: {
			'no-restricted-syntax': ['error', ...failLoudSyntax]
		}
	},
	{
		// Flat config replaces a rule's options rather than merging them, so the edge repeats
		// the fail-loud selectors beside its own.
		files: edgeFiles,
		ignores: ['**/*.test.ts'],
		rules: {
			'no-restricted-syntax': ['error', ...failLoudSyntax, ...edgeBoilerplateSyntax]
		}
	},
	{
		// The browser reads the wall clock through `deviceClock`; these adapters own a real timer or the clock itself.
		files: ['**/*.svelte', '**/*.svelte.ts'],
		ignores: [
			'src/lib/dates/device-clock.svelte.ts',
			'src/lib/privacy/veil.svelte.ts',
			'src/lib/privacy/device-unlock.svelte.ts',
			'src/lib/privacy/unlock-hint.svelte.ts',
			'src/lib/pwa/outbox.svelte.ts'
		],
		rules: {
			'no-restricted-syntax': [
				'error',
				...failLoudSyntax,
				{
					selector:
						"NewExpression[callee.name='Date'][arguments.length=0], CallExpression[callee.object.name='Date'][callee.property.name='now']",
					message:
						'Wall-clock read in the browser: use deviceClock.now() from #lib/dates/device-clock.svelte, and issueCommand() to stamp a command, instead (docs/dev/lint-rules.md#wall-clock-in-the-browser).'
				}
			]
		}
	},
	{
		files: ['**/*.svelte'],
		rules: {
			// A `$bindable` prop is written for the parent, which this rule cannot see.
			'no-useless-assignment': 'off'
		}
	},
	{
		// Tests may wire the real thing: an integration test is the composition root's caller.
		files: ['src/**'],
		ignores: ['src/routes/**', 'src/hooks.server.ts', 'src/lib/server/services/**', '**/*.test.ts'],
		rules: {
			'@typescript-eslint/no-restricted-imports': ['error', { patterns: servicesImports }]
		}
	},
	{
		// Kit 3's `enhance` navigates to the action's URL; the wrapper keeps the answer on the page.
		files: ['src/**/*.{ts,svelte}'],
		ignores: ['src/lib/forms/enhance.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					paths: [
						{
							name: '$app/forms',
							importNames: ['enhance'],
							message:
								'Kit enhance navigates away: use enhance from #lib/forms/enhance.js instead (docs/dev/lint-rules.md#kit-enhance).'
						}
					]
				}
			]
		}
	},
	{
		files: frameworkFreeFolders,
		ignores: frameworkExceptions,
		rules: {
			'no-restricted-imports': ['error', { patterns: frameworkImports }]
		}
	},
	{
		files: frameworkFreeFolders,
		ignores: [...frameworkExceptions, '**/*.svelte.ts'],
		rules: {
			'no-restricted-imports': ['error', { patterns: pureImports }]
		}
	},
	{
		// A long module is a prompt to split it by concern, not a failure: a warning, not an error.
		files: ['src/**/*.{ts,svelte}'],
		ignores: ['**/*.test.ts', ...longFileExceptions],
		rules: {
			'max-lines': ['warn', { max: 350 }]
		}
	},
	{
		files: ['src/**/*.{ts,js,svelte}', 'e2e/**/*.ts', '*.js', 'eslint-rules/**'],
		ignores: commentStyleExceptions,
		plugins: { local: commentStyle },
		rules: { 'local/comment-style': 'error' }
	},
	{
		// A cast overrides the compiler; tests build fixtures and may cast freely, but never chain.
		files: ['src/**/*.{ts,js,svelte}', 'e2e/**/*.ts'],
		ignores: doubleCastExceptions,
		plugins: { 'type-assertions': typeAssertions },
		rules: { 'type-assertions/no-double-assertion': 'error' }
	},
	{
		// Existing unexplained casts sit in `eslint-rules/cast-baseline.json`, a warning until someone explains or removes them.
		files: ['src/**/*.{ts,js,svelte}'],
		ignores: ['**/*.test.ts'],
		plugins: { 'type-assertions': typeAssertions },
		rules: { 'type-assertions/cast-needs-reason': 'warn' }
	},
	{
		// A warning until the cleanup tasks; the `ignore` parts keep the same files out of the cross-file index.
		files: ['src/**/*.{ts,js,svelte}'],
		ignores: ['**/*.test.ts', '**/testing/**', 'src/lib/i18n/messages/**'],
		plugins: { 'magic-strings': magicStrings },
		rules: {
			'magic-strings/magic-strings': [
				'warn',
				{ root: 'src', ignore: ['.test.ts', '/testing/', '/i18n/messages/'] }
			]
		}
	},
	{
		// A warning, never an error: boundaries that take raw input are exempt by name (`parse*`, `validate*`, …).
		files: ['src/**/*.{ts,js}'],
		ignores: ['**/*.test.ts', '**/testing/**'],
		plugins: { 'unknown-signatures': unknownSignatures },
		rules: { 'unknown-signatures/no-unknown-signature': 'warn' }
	}
);
