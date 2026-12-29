import { afterAll, describe, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RuleTester } from 'eslint';
import svelteParser from 'svelte-eslint-parser';
import ts from 'typescript-eslint';
import magicStrings from './magic-strings.js';

RuleTester.describe = describe;
RuleTester.it = test;

// Written per run: a committed `.svelte` fixture would count as a UI change for scripts/pr-check.ts.
const FIXTURES: Record<string, string> = {
	'i18n.ts': 'export const t = (key: string): string => key;',
	'shared.ts': `import { t } from './i18n';
export const TAKEN = 'exported-literal';
const KINDS = ['const-literal'] as const;
type Kind = 'type-literal';
const keyed = { 'object-key': 1 };
export function label(kind: Kind): string {
	return keyed['object-key'] ? t('key-literal') : \`\${KINDS[0]}\${kind}shared-literal\`.concat('shared-literal');
}`,
	'view.svelte': `<script lang="ts">
	let { on }: { on: boolean } = $props();
	const fallback = 'script-literal';
</script>
<p class={on ? 'class-literal' : ''}>{on ? 'svelte-literal' : fallback}</p>`,
	'testing/fake.ts': "export const fake = () => 'test-only-literal';"
};
const ROOT = mkdtempSync(join(tmpdir(), 'magic-strings-'));
afterAll(() => rmSync(ROOT, { recursive: true, force: true }));
mkdirSync(join(ROOT, 'testing'));
for (const [name, code] of Object.entries(FIXTURES)) writeFileSync(join(ROOT, name), code);
const options = [{ root: ROOT, ignore: ['/testing/'] }];
const filename = `${ROOT}/current.ts`;
const svelte = { parser: svelteParser, parserOptions: { parser: ts.parser } };

const tester = new RuleTester({ languageOptions: { parser: ts.parser } });
const rule = magicStrings.rules['magic-strings'];

const valid = (code: string, extra: Partial<RuleTester.ValidTestCase> = {}) => ({
	code,
	filename,
	options,
	...extra
});
const compared = (code: string, value = 'birthday', extra = {}) => ({
	...valid(code, extra),
	errors: [{ messageId: 'compared', data: { value } }]
});
const repeated = (code: string, value: string, files = 1) => ({
	...valid(code),
	errors: [{ messageId: 'repeated', data: { value, files: String(files) } }]
});

tester.run('magic-strings', rule, {
	valid: [
		// Not compared and in this file only, however often.
		valid("const a = 'solo-literal'; const b = 'solo-literal';"),
		valid("const a = 'shared-literal';", { filename: `${ROOT}/shared.ts` }),
		// Shorter than three characters.
		valid("const a = 'ab'; const b = 'xy';"),
		// Comparisons that no constant would name.
		valid("if (name === '') {}"),
		valid("if (typeof x === 'string') {}"),
		valid("switch (typeof x) { case 'string': break; }"),
		// Import paths.
		valid("import a from 'shared-literal';"),
		valid("export * from 'shared-literal';"),
		valid("const m = import('shared-literal');"),
		// Object keys, written or read.
		valid("const o = { 'shared-literal': 1 };"),
		valid("const v = o['shared-literal'];"),
		valid("const has = 'shared-literal' in o;"),
		valid("class C { 'shared-literal' = 1; }"),
		valid("enum E { A = 'shared-literal' }"),
		// Translation calls.
		valid("t('shared-literal');"),
		valid("i18n.t('shared-literal');"),
		valid("say(locals, 'shared-literal');"),
		valid("phrase('shared-literal');"),
		valid("messageKey('shared-literal');"),
		valid("t(on ? 'shared-literal' : 'svelte-literal');"),
		// Types and directives.
		valid("type K = 'shared-literal';"),
		valid("'use strict';"),
		// Constant definitions.
		valid("const KINDS = ['shared-literal'] as const;"),
		valid("const KIND = 'shared-literal' as const;"),
		valid("export const KIND = 'shared-literal';"),
		valid("export const MAP = { a: ['shared-literal'] };"),
		// Uses elsewhere that are exempt do not count.
		valid("const a = 'exported-literal';"),
		valid("const a = 'const-literal';"),
		valid("const a = 'type-literal';"),
		valid("const a = 'object-key';"),
		valid("const a = 'key-literal';"),
		valid("const a = 'class-literal';"),
		// Template literals are not counted, and ignored folders are not indexed.
		valid('const a = `shared-literal`;'),
		valid("const a = 'test-only-literal';"),
		// CSS class names in a template.
		valid("<div class={on ? 'shared-literal' : 'svelte-literal'}></div>", {
			filename: `${ROOT}/current.svelte`,
			languageOptions: svelte
		}),
		valid("<div class={['shared-literal', on && 'svelte-literal']}></div>", {
			filename: `${ROOT}/current.svelte`,
			languageOptions: svelte
		})
	],
	invalid: [
		compared("if (kind === 'birthday') {}"),
		compared("if (kind !== 'birthday') {}"),
		compared("if ('birthday' == kind) {}"),
		compared("switch (kind) { case 'birthday': break; }"),
		compared("export const isBirthday = (kind) => kind === 'birthday';"),
		compared("if (kind === 'x') {}", 'x'),
		// Compared and repeated: one finding.
		compared("if (kind === 'shared-literal') {}", 'shared-literal'),
		compared("{#if kind === 'birthday'}<p></p>{/if}", 'birthday', {
			filename: `${ROOT}/current.svelte`,
			languageOptions: svelte
		}),
		compared("<div class:on={kind === 'birthday'}></div>", 'birthday', {
			filename: `${ROOT}/current.svelte`,
			languageOptions: svelte
		}),
		repeated("const a = 'shared-literal';", 'shared-literal'),
		repeated("const a = 'svelte-literal';", 'svelte-literal'),
		repeated("const a = 'script-literal';", 'script-literal'),
		repeated("label('shared-literal');", 'shared-literal'),
		{
			...valid("const a = 'shared-literal'; const b = 'shared-literal';"),
			errors: [
				{ messageId: 'repeated', data: { value: 'shared-literal', files: '1' } },
				{ messageId: 'repeated', data: { value: 'shared-literal', files: '1' } }
			]
		},
		{
			...valid("const a = 'shared-literal';", { filename: `${ROOT}/view.svelte` }),
			code: "<script>const a = 'shared-literal';</script>",
			languageOptions: svelte,
			errors: [{ messageId: 'repeated', data: { value: 'shared-literal', files: '1' } }]
		}
	]
});
