import { describe, expect, test } from 'bun:test';
import { Linter } from 'eslint';
import ts from 'typescript-eslint';
import typeAssertions from './type-assertions.js';

const linter = new Linter();
const config = [
	{
		files: ['**/*.ts'],
		languageOptions: { parser: ts.parser },
		plugins: { 'type-assertions': typeAssertions },
		rules: {
			'type-assertions/no-double-assertion': 'error',
			'type-assertions/cast-needs-reason': 'warn'
		}
	}
] as Linter.Config[];

const lint = (code: string) =>
	linter.verify(code, config, 'fixture.ts').map((m) => ({ rule: m.ruleId, severity: m.severity }));
const DOUBLE = { rule: 'type-assertions/no-double-assertion', severity: 2 };
const PLAIN = { rule: 'type-assertions/cast-needs-reason', severity: 1 };

describe('no-double-assertion', () => {
	test('`as unknown as` is an error, and only that one finding', () => {
		expect(lint('const y = x as unknown as Y;')).toEqual([DOUBLE]);
	});
	test('`as any as` is an error', () => {
		expect(lint('const y = x as any as Y;')).toEqual([DOUBLE]);
	});
	test('a longer chain is one finding per extra link', () => {
		expect(lint('const y = x as A as B as C;')).toEqual([DOUBLE, DOUBLE]);
	});
	test('a `// cast:` reason does not excuse a chain', () => {
		expect(lint('const y = x as unknown as Y; // cast: because')).toEqual([DOUBLE]);
	});
});

describe('angle-bracket assertions', () => {
	test('a chain is an error', () => {
		expect(lint('const y = <Y>(<unknown>x);')).toEqual([DOUBLE]);
	});
	test('a plain one needs a reason', () => {
		expect(lint('const y = <Y>x;')).toEqual([PLAIN]);
		expect(lint('const y = <Y>x; // cast: checked above')).toEqual([]);
	});
});

describe('cast-needs-reason', () => {
	test('a plain cast is flagged', () => {
		expect(lint('const y = x as Y;')).toEqual([PLAIN]);
	});
	test('a same-line `// cast:` reason passes', () => {
		expect(lint('const y = x as Y; // cast: the schema guarantees it')).toEqual([]);
	});
	test('an empty reason does not pass', () => {
		expect(lint('const y = x as Y; // cast:')).toEqual([PLAIN]);
	});
	test('a reason on another line does not pass', () => {
		expect(lint('// cast: nope\nconst y = x as Y;')).toEqual([PLAIN]);
	});
	test('`as const` is not a cast', () => {
		expect(lint('const y = ["a"] as const;')).toEqual([]);
	});
	test('code without a cast is clean', () => {
		expect(lint('const y: Y = x;')).toEqual([]);
	});
});
