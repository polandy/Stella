// What may not change while the tests are locked (docs/dev/08 §8.4.3).

import type { ChangedFile } from './changed-coverage';
import { FORMATTED, quote, type Change, type Failure, type Step } from './quick-check';

const TEST = /\.(?:test|spec)\.[jt]s$/;
// A config file also counts below a folder, where it overrules the one at the root.
const RULES =
	/^(?:eslint-rules|scripts|\.claude|\.github)\/|^(?:types-baseline|long-files|comment-style-files)\.json$|(?:^|\/)(?:CLAUDE\.md|AGENTS\.md|(?:eslint|prettier|vite|svelte|playwright)\.config\.[^/]*|package\.yaml|\.env\.test|tsconfig[^/]*\.json|bunfig\.toml|\.prettierrc[^/]*|\.prettierignore|\.editorconfig|\.gitignore|\.gitattributes)$|\/package\.json$/;
// Not tests, but they decide what a test or this check says.
const TEST_SUPPORT =
	/^src\/lib\/(?:quick-check|pr-check|changed-coverage|types-ratchet|spec-coverage|ci-reuse)[^/]*\.ts$|\/testing\/|fixtures?\b|-(?:preload|testing)\.ts$|\/(?:test|fake)-[^/]*\.ts$|^src\/lib\/design\/css-tokens\.ts$|^e2e\//;
const SILENCED =
	/eslint-disable|\/\*\s*eslint(?=\s)|prettier-ignore|@ts-(?:ignore|expect-error|nocheck)|\/\/\s*untested:/g;
// A member is `.name` or `['name']`, and may stand on the next line.
const SWITCHED_OFF =
	/\b(?:test|it|describe)(?:\s*(?:\??\.\w+|(?:\?\.)?\[\s*(['"`])\w+\1\s*\]))*?\s*(?:\??\.(?:skip|only|todo|skipIf|todoIf|if|failing|fixme)\b|(?:\?\.)?\[\s*(['"`])(?:skip|only|todo|skipIf|todoIf|if|failing|fixme)\2\s*\])|\bx(?:it|test|describe)\b/g;

/** The first added line of each match, which may span lines. */
function linesOf(pattern: RegExp, text: string, added: readonly number[]): number[] {
	return [...text.matchAll(pattern)].flatMap(({ 0: found, index }) => {
		const first = text.slice(0, index).split('\n').length;
		const last = first + found.split('\n').length - 1;
		return added.find((line) => line >= first && line <= last) ?? [];
	});
}

const IMPORTED = /(?:\/index)?\.(?:[cm]?[jt]sx?|json)$/;

/** What an import without its ending names, or null for a file no import finds. */
const importName = (path: string) => (IMPORTED.test(path) ? path.replace(IMPORTED, '') : null);

/** The breaches of the lock, from what differs from the locked commit (docs/dev/08 §8.4.3). */
export function lockFailures(
	changes: readonly Change[],
	written: readonly ChangedFile[],
	manifestChanged: boolean,
	/** Every path of the locked commit. */
	locked: readonly string[]
): Failure[] {
	const support = new Set(locked.filter((path) => TEST_SUPPORT.test(path)).map(importName));
	const breach = (where: string, text: string, path: string): Failure => ({
		where,
		text,
		alone: `git diff "$STELLA_LOCK_FROM" -- ${quote(path)}`
	});
	const files = changes.flatMap(({ status, path }) => {
		const isNew = status === 'A';
		if (isNew && TEST.test(path)) return [];
		if (RULES.test(path)) return [breach(path, 'a rule file is locked: put it back', path)];
		const name = importName(path);
		if (isNew && name !== null && support.has(name)) {
			return [breach(path, 'an import could find it instead of locked test support', path)];
		}
		if (isNew || !(TEST.test(path) || TEST_SUPPORT.test(path))) return [];
		return [breach(path, 'a test or its support is locked: put it back, change the code', path)];
	});
	const lines = written
		.filter(({ path }) => FORMATTED.test(path))
		.flatMap(({ path, text, lines: added }) => {
			const silenced = linesOf(SILENCED, text, added);
			const off = TEST.test(path) ? linesOf(SWITCHED_OFF, text, added) : [];
			return [...new Set([...silenced, ...off])]
				.sort((a, b) => a - b)
				.map((number) =>
					breach(`${path}:${number}`, 'switches a check or a test off: fix the cause', path)
				);
		});
	const manifest = manifestChanged
		? [
				breach(
					'package.json',
					'all but its version and packages is locked: put it back',
					'package.json'
				)
			]
		: [];
	return [...files, ...manifest, ...lines];
}

export const lockStep = (failures: readonly Failure[]): Step => ({
	name: 'lock',
	state: failures.length > 0 ? 'red' : 'ok',
	failures
});
