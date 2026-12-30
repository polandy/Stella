// What a checkout holds, for the quick check and its Stop hook (docs/dev/08 §8.4.3, §8.4.4); all of it reads the current folder.

import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseNameStatus, type Change } from '../src/lib/quick-check';

export const lockCommit = process.env.STELLA_LOCK_FROM;

export function git(...args: string[]): string {
	const run = Bun.spawnSync(['git', '-c', 'core.quotepath=false', '--literal-pathspecs', ...args]);
	if (run.exitCode !== 0) throw new Error(`git ${args[0]}: ${run.stderr.toString().trim()}`);
	return run.stdout.toString();
}

/** The user's own git settings must not change what is read here. */
export const diff = (...args: string[]) =>
	git('diff', '--no-ext-diff', '--no-textconv', '--no-color', ...args);

/** Without nested repositories, which git lists as a folder. */
export function untracked(): string[] {
	const listed = git('ls-files', '-z', '--others', '--exclude-standard').split('\0');
	return listed.filter((path) => path && !path.endsWith('/'));
}

/** What differs from the commit, committed or not; a rename is a deletion and an addition. */
export function changesSince(commit: string): Change[] {
	return [
		...parseNameStatus(diff('--name-status', '--no-renames', '-z', commit)),
		...untracked().map((path) => ({ status: 'A', path }))
	];
}

/** Of a link its target path, as git stores it. */
export function contentOf(path: string): string | Buffer {
	return lstatSync(path).isSymbolicLink() ? readlinkSync(path) : readFileSync(path);
}

export function mergeBase(): string | null {
	const run = Bun.spawnSync(['git', 'merge-base', 'origin/main', 'HEAD']);
	return run.exitCode === 0 ? run.stdout.toString().trim() : null;
}

/** By content alone, so that adding or committing a file changes nothing. */
export function hashOf(changes: readonly Change[]): string {
	const hash = createHash('sha256');
	for (const { status, path } of [...changes].sort((a, b) => (a.path < b.path ? -1 : 1))) {
		hash.update(`\0${path}\0`);
		if (status === 'D') hash.update('deleted');
		else hash.update(`${lstatSync(path).mode & 0o111}\0`).update(contentOf(path));
	}
	return hash.digest('hex');
}

/** Names everything the check judges: the base, the lock and every file, documents too, as tests read them. */
export function stateKey(): string {
	const base = mergeBase() ?? 'HEAD';
	return `${base} ${lockCommit ?? '-'} ${hashOf(changesSince(base))}`;
}

/** The check's own folder in the git directory of this worktree. */
export function ownFolder(): string {
	const own = resolve(git('rev-parse', '--git-path', 'stella-quick-check').trim());
	mkdirSync(own, { recursive: true });
	return own;
}

const greenFile = () => join(ownFolder(), 'green');

export const rememberGreen = (key: string) => writeFileSync(greenFile(), key);
export const forgetGreen = () => rmSync(greenFile(), { force: true });

export function isKnownGreen(key: string): boolean {
	try {
		return readFileSync(greenFile(), 'utf8') === key;
	} catch {
		return false; // Nothing was green here yet.
	}
}
