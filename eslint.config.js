import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import svelte from 'eslint-plugin-svelte';
import globals from 'globals';
import ts from 'typescript-eslint';

// The framework's own modules. Business logic is plain TypeScript (docs/dev/08 §8.3), so these
// may only be imported at the edges: routes, hooks and the browser adapters.
const frameworkImports = [
	{
		group: ['$app', '$app/*', '$env', '$env/*', '@sveltejs/kit', '@sveltejs/kit/*'],
		message:
			'Framework-agnostic code: SvelteKit belongs at the edges (routes/hooks), see docs/dev/08 §8.3.'
	}
];

// A pure module's plain `.ts` also leaves Svelte's runtime to its `*.svelte.ts` adapter, so a
// unit test runs without it. Easing curves are plain functions of a number, so they may stay.
const pureImports = [
	...frameworkImports,
	{
		regex: '^svelte(/(?!easing$).*)?$',
		message: 'Pure logic: Svelte runtime belongs in the *.svelte.ts browser adapter (CLAUDE.md).'
	}
];

// Only the edge may import `services/` (docs/dev/08 §8.3), any module inside it; `import type`
// stays open for narrow deps. `boundary.test.ts` checks the same with exact relative paths.
const servicesImports = [
	{
		regex: '^(#lib/server/|(\\.{1,2}/)+([\\w-]+/)*)services(/.*)?$',
		allowTypeImports: true,
		message: 'Only routes and hooks.server.ts wire concretes; take a `deps` argument instead.'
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

// Files already past the size at which a module is worth splitting; the list only shrinks.
const longFileExceptions = [
	'src/lib/components/circle/ArrangeBoard.svelte',
	'src/lib/components/graph/GraphExplorer.svelte',
	'src/lib/components/graph/explorer-view.svelte.ts',
	'src/lib/components/immich/NewcomerRow.svelte',
	'src/lib/components/people/KinSuggestions.svelte',
	'src/lib/components/people/PersonSearchSelect.svelte',
	'src/lib/components/person/AddRelationshipForm.svelte',
	'src/lib/components/person/IdentityCard.svelte',
	'src/lib/components/person/ImmichFacePicker.svelte',
	'src/lib/components/person/RelationshipList.svelte',
	'src/lib/components/person/RelationshipsSection.svelte',
	'src/lib/components/person/StorySection.svelte',
	'src/lib/components/stream/MomentComposer.svelte',
	'src/lib/components/stream/StoryTimeline.svelte',
	'src/lib/i18n/messages/en/contact.ts',
	'src/lib/server/db/api-import-repository.ts',
	'src/lib/server/db/demo-people.ts',
	'src/lib/server/db/demo-seed.ts',
	'src/lib/server/domain/activity/activity.ts',
	'src/lib/server/domain/archive/document.ts',
	'src/lib/server/domain/circles/arrange-people.ts',
	'src/lib/server/domain/circles/circle-photos.ts',
	'src/lib/server/domain/contacts/last-names.ts',
	'src/lib/server/domain/gifts/gifts.ts',
	'src/lib/server/domain/homes/homes.ts',
	'src/lib/server/domain/import/monica/json-export.ts',
	'src/lib/server/domain/import/monica/monica-export.ts',
	'src/routes/(app)/+layout.svelte',
	'src/routes/(app)/circles/\\[id\\]/+page.svelte',
	'src/routes/(app)/search/+page.svelte',
	'src/routes/(app)/settings/+page.svelte',
	'src/routes/(app)/settings/immich/+page.svelte'
];

// A command's refusal is already an answer; anything it throws is ours, and must reach
// `handleError` to be logged rather than turn into a form message (docs/dev/04 §4.4).
const failLoudSyntax = [
	{
		selector:
			"CallExpression[callee.property.name='catch'][callee.object.callee.name='dispatchCommand']",
		message:
			'Do not catch dispatchCommand: refusals come back as its outcome, everything else must reach handleError (docs/dev/08 §8.2 item 11).'
	}
];

// Edge boilerplate that has one shared home (docs/dev/04 §4.4). A copy is a place to get the
// status, the path or the household wrong, and a wall-clock read disagrees with the `clock`.
const edgeBoilerplateSyntax = [
	{
		selector:
			"IfStatement[test.operator='!'][test.argument.object.name='locals'][test.argument.property.name='user'] > ThrowStatement.consequent > CallExpression.argument[callee.name='redirect']",
		message:
			'Use requireViewer(locals) / requireUser(locals) from #lib/server/auth/guards instead of a hand-written login redirect.'
	},
	{
		selector:
			"NewExpression[callee.name='Date'], CallExpression[callee.object.name='Date'][callee.property.name='now']",
		message:
			'The edge reads time off the injected clock: todayFor(systemClock) from #lib/dates/today, or clock.now() (docs/dev/08 §8.2 item 10).'
	},
	{
		selector:
			"FunctionDeclaration[id.name='key'], VariableDeclarator[id.name='key'][init.type=/FunctionExpression$/]",
		message: 'Use messageKey() from #lib/i18n/translate instead of a local key() helper.'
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
						'Read the browser clock through deviceClock.now() from #lib/dates/device-clock.svelte, and stamp a command with issueCommand() (docs/dev/08 §8.2 item 10).'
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
							message: 'Use enhance from #lib/forms/enhance.js (it stays on the page).'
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
	}
);
