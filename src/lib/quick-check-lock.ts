// What may not change while the tests are locked (docs/dev/08 §8.4.3).

import type { ChangedFile } from './changed-coverage';
import { CODE, quote, type Change, type Failure, type Step } from './quick-check';

const TEST = /\.(?:test|spec)\.[jt]s$/;
// A config file also counts below a folder, where it overrules the one at the root.
const RULES =
	/^(?:eslint-rules|scripts|\.claude|\.github)\/|^(?:types-baseline|long-files|comment-style-files)\.json$|(?:^|\/)(?:CLAUDE\.md|AGENTS\.md|(?:eslint|prettier)\.config\.[^/]*|tsconfig[^/]*\.json|bunfig\.toml|\.prettierrc[^/]*|\.prettierignore|\.editorconfig|\.gitignore|\.gitattributes)$|\/package\.json$/;
// Not tests, but they decide what a test or this check says.
const TEST_SUPPORT =
	/^src\/lib\/(?:quick-check|pr-check|changed-coverage|types-ratchet|spec-coverage|ci-reuse)[^/]*\.ts$|\/testing\/|fixtures?\b|-(?:preload|testing)\.ts$|\/(?:test|fake)-[^/]*\.ts$|^src\/lib\/design\/css-tokens\.ts$|^e2e\/|^(?:vite|playwright)\.config\.ts$/;
const SILENCED = /eslint-disable|@ts-(?:ignore|expect-error|nocheck)|\/\/\s*untested:/;
const SWITCHED_OFF =
	/\b(?:test|it|describe)(?:\.\w+)*\.(?:skip|only|todo|skipIf|todoIf|if|failing|fixme)\b|\bx(?:it|test|describe)\b/;

/** The breaches of the lock, from what differs from the locked commit (docs/dev/08 §8.4.3). */
export function lockFailures(
	changes: readonly Change[],
	written: readonly ChangedFile[],
	manifestChanged: boolean
): Failure[] {
	const breach = (where: string, text: string, path: string): Failure => ({
		where,
		text,
		alone: `git diff "$STELLA_LOCK_FROM" -- ${quote(path)}`
	});
	const files = changes.flatMap(({ status, path }) => {
		const isNew = status === 'A';
		if (isNew && TEST.test(path)) return [];
		if (RULES.test(path)) return [breach(path, 'a rule file is locked: put it back', path)];
		if (isNew || !(TEST.test(path) || TEST_SUPPORT.test(path))) return [];
		return [breach(path, 'a test or its support is locked: put it back, change the code', path)];
	});
	const lines = written
		.filter(({ path }) => CODE.test(path))
		.flatMap(({ path, text, lines: added }) => {
			const source = text.split('\n');
			return added
				.filter((number) => {
					const line = source[number - 1] ?? '';
					return SILENCED.test(line) || (TEST.test(path) && SWITCHED_OFF.test(line));
				})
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
