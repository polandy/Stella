// What a checkout holds, for the quick check and its Stop hook (docs/dev/08 §8.4.3, §8.4.4); all of it reads the current folder.

import { createHash } from 'node:crypto';
import {
	existsSync,
	lstatSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	realpathSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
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
		const file = status === 'D' ? null : lstatSync(path);
		const kind = !file ? 'deleted' : file.isSymbolicLink() ? 'link' : `file ${file.mode & 0o111}`;
		const content = Buffer.from(file ? contentOf(path) : '');
		// With the lengths, no two sets of files give the same bytes.
		hash.update(`${kind} ${Buffer.byteLength(path)} ${content.length}\0${path}`).update(content);
	}
	return hash.digest('hex');
}

/** The full id of a commit, or null if there is none of that name. */
export function resolveCommit(name: string): string | null {
	const wanted = ['--verify', '--quiet', '--end-of-options', `${name}^{commit}`];
	const run = Bun.spawnSync(['git', 'rev-parse', ...wanted]);
	return run.exitCode === 0 ? run.stdout.toString().trim() : null;
}

export const isBehindHead = (commit: string) =>
	Bun.spawnSync(['git', 'merge-base', '--is-ancestor', commit, 'HEAD']).exitCode === 0;

/** What the lock judges besides the working tree: the commit meant, and what HEAD holds. */
function lockState(): string {
	if (lockCommit === undefined) return '-';
	const commit = resolveCommit(lockCommit);
	if (commit === null) return 'unknown';
	return `${commit} ${isBehindHead(commit)} ${git('rev-parse', 'HEAD^{tree}').trim()}`;
}

/** The installed packages and tools by inode, time and size: cheap, and blind to an edit inside a package. */
function installed(folder = 'node_modules', seen = new Set<string>()): string[] {
	const list = (path: string) =>
		existsSync(path) && statSync(path).isDirectory() ? readdirSync(path).sort() : [];
	const mark = (path: string) => {
		const file = existsSync(path) ? statSync(path) : null;
		return `${path} ${file?.ino} ${file?.mtimeMs} ${file?.size}`;
	};
	/** One line for a plain file where a folder belongs, so that its coming and going leave a trace. */
	const plainFile = (path: string) =>
		existsSync(path) && !statSync(path).isDirectory() ? [`${path} no folder`] : [];
	const instead = plainFile(folder);
	if (instead.length > 0) return instead;
	if (!existsSync(folder)) return [];
	const real = realpathSync(folder);
	// Seen already: a circle among links, or the same folder under a second name. One line tells them apart.
	if (seen.has(real)) return [`${folder} ${real}`];
	seen.add(real);
	return list(folder).flatMap((name) => {
		const path = join(folder, name);
		if (name === '.bin') {
			const lines = plainFile(path);
			return lines.length > 0 ? lines : list(path).map((tool) => mark(join(path, tool)));
		}
		if (name.startsWith('.')) return []; // A tool's own cache.
		if (name.startsWith('@')) return installed(path, seen);
		return [mark(join(path, 'package.json')), ...installed(join(path, 'node_modules'), seen)];
	});
}

/** Names the base, the lock, every changed file (documents too, as tests read them) and the install; not what git ignores or is told to skip. */
export function stateKey(): string {
	const base = mergeBase() ?? 'HEAD';
	const install = createHash('sha256').update(installed().join('\n')).digest('hex');
	return `${base} ${lockState()} ${hashOf(changesSince(base))} ${install}`;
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
