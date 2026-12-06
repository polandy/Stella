import { describe, expect, test } from 'bun:test';
import { Linter } from 'eslint';
import ts from 'typescript-eslint';
import unknownSignatures from './unknown-signatures.js';

const linter = new Linter();
const config = [
	{
		files: ['**/*.ts'],
		languageOptions: { parser: ts.parser },
		plugins: { 'unknown-signatures': unknownSignatures },
		rules: { 'unknown-signatures/no-unknown-signature': 'warn' }
	}
] as Linter.Config[];

const lint = (code: string) =>
	linter.verify(code, config, 'fixture.ts').map((m) => ({ rule: m.ruleId, severity: m.severity }));
const WARN = { rule: 'unknown-signatures/no-unknown-signature', severity: 1 };

describe('no-unknown-signature', () => {
	test('an exported arrow `(x: unknown) => unknown` warns once', () => {
		expect(lint('export const f = (x: unknown): unknown => x;')).toEqual([WARN]);
	});
	test('an exported function with `unknown` in a parameter warns', () => {
		expect(lint('export function f(x: unknown): string { return String(x); }')).toEqual([WARN]);
	});
	test('`unknown` nested in a return type warns', () => {
		expect(lint('export function f(): Record<string, unknown> { return {}; }')).toEqual([WARN]);
	});
	test('a type guard does not warn', () => {
		expect(lint('export const isRow = (x: unknown): x is Row => true;')).toEqual([]);
		expect(lint('export function assertRow(x: unknown): asserts x is Row {}')).toEqual([]);
	});
	test('a parse entry point does not warn', () => {
		expect(lint('export const parseRow = (raw: unknown): Row => raw as Row;')).toEqual([]);
		expect(lint('export function validateInput(raw: unknown): void {}')).toEqual([]);
	});
	test('a function that is not exported does not warn', () => {
		expect(lint('const f = (x: unknown): unknown => x;')).toEqual([]);
	});
	test('a concrete signature does not warn', () => {
		expect(lint('export const f = (x: string): number => x.length;')).toEqual([]);
	});
	test('`unknown` only in the body does not warn', () => {
		expect(lint('export function f(x: string) { const y: unknown = x; return y; }')).toEqual([]);
	});
});
