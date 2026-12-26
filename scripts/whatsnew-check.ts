// Rules R1 to R5 for whatsnew.md (docs/dev/09 §9.3); run by pr-check.ts and by hand.
import { DEFAULT_LOCALE, LOCALES } from '../src/lib/i18n/locales';
import {
	compareVersions,
	parseWhatsNew,
	WhatsNewError,
	type WhatsNew
} from '../src/lib/whatsnew/parse';

const FILE = 'whatsnew.md';
const CHANGELOG = 'CHANGELOG.md';
const MANIFEST = '.release-please-manifest.json';
const HINT = '(skill `whatsnew`, docs/dev/09)';
const MAX_SECTIONS = 20;

const FENCE = /^ {0,3}(`{3,}|~{3,})[\s\S]*?(?:^ {0,3}\1[`~]*[ \t]*$|(?![\s\S]))/gm;
const NO_NEWS = /^Whats-New: none \([^)\n]*[^)\s][^)\n]*\)[ \t]*$/m;

/** The breach when a `feat` PR neither writes a release text nor says why not; null without a body. */
export function releaseTextProblem(pr: {
	readonly title: string;
	readonly body: string | null;
	readonly files: readonly string[];
}): string | null {
	if (!/^feat\b/.test(pr.title) || pr.body === null || pr.files.includes(FILE)) return null;
	if (NO_NEWS.test(pr.body.replace(FENCE, ''))) return null;
	return `A \`feat\` PR changes ${FILE} or says \`Whats-New: none (<reason>)\` on a line of its body ${HINT}`;
}

/** What one revision of the repository says; `text` is null without a whatsnew.md. */
export interface Tree {
	readonly text: string | null;
	readonly version: string;
	readonly changelog: string;
}

/** Each version of the changelog, with whether it lists Features. */
function changelogVersions(changelog: string): Map<string, boolean> {
	const versions = new Map<string, boolean>();
	for (const block of changelog.split(/^(?=###? \[?\d+\.\d+\.\d+)/m)) {
		const version = /^###? \[?(\d+\.\d+\.\d+)/.exec(block)?.[1];
		if (version !== undefined) versions.set(version, /^### Features$/m.test(block));
	}
	return versions;
}

/** The raw text of the header and of each section, without blank lines. */
function rawSections(text: string): { header: string; sections: Map<string, string> } {
	const lines = text.split('\n').map((line) => line.trimEnd());
	const [header = '', ...rest] = lines
		.filter(Boolean)
		.join('\n')
		.split(/^(?=## )/m);
	return {
		header: header.trim(),
		sections: new Map(rest.map((s) => [s.split('\n', 1).join('').slice(3), s.trim()]))
	};
}

/** Whether the release that the tree is at owes a section. */
function owesText(tree: Tree, since: string): boolean {
	return (
		compareVersions(tree.version, since) >= 0 &&
		changelogVersions(tree.changelog).get(tree.version) === true
	);
}

function frozenProblems(head: string, parsed: WhatsNew, base: Tree): string[] {
	if (base.text === null) return [];
	const before = rawSections(base.text);
	const after = rawSections(head);
	const problems: string[] = [];
	if (before.header !== after.header) {
		problems.push('the header (`languages:`, `since:`) may not change');
	}
	const frozen = (version: string) => compareVersions(version, base.version) <= 0;
	const kept = [...before.sections.keys()].filter((v) => after.sections.has(v));
	for (const [version, section] of before.sections) {
		if (!frozen(version)) continue;
		const now = after.sections.get(version);
		if (now === undefined) {
			if (kept.some((other) => compareVersions(other, version) < 0)) {
				problems.push(`${version} is released and only the oldest may be deleted`);
			}
		} else if (now !== section) {
			problems.push(`${version} is released and may not change: a correction is a new point`);
		}
	}
	for (const version of after.sections.keys()) {
		const missing = version === base.version && owesText(base, parsed.since);
		if (frozen(version) && !before.sections.has(version) && !missing) {
			problems.push(`${version} is released and gets no new text`);
		}
	}
	return problems;
}

function breaches(tree: Tree, parsed: WhatsNew, base?: Tree): string[] {
	const problems: string[] = [];
	const wanted = [DEFAULT_LOCALE, ...LOCALES.filter((l) => l !== DEFAULT_LOCALE)].join(', ');
	const languages = parsed.languages.join(', ');
	if (languages !== wanted) {
		problems.push(`"languages: ${languages}" must be the app's, default first: ${wanted}`);
	}
	const versions = parsed.releases.map((r) => r.version);
	if (versions.length > MAX_SECTIONS) {
		problems.push(`${versions.length} sections, at most ${MAX_SECTIONS}: delete from the bottom`);
	}
	versions.forEach((version, index) => {
		const above = versions[index - 1];
		if (above !== undefined && compareVersions(above, version) <= 0) {
			problems.push(`${version} stands below ${above}: newest first, each once`);
		}
	});
	const pending = versions.filter((v) => compareVersions(v, tree.version) > 0);
	if (pending.length > 1) {
		problems.push(
			`${pending.join(', ')} are above the released ${tree.version}, only one may be pending`
		);
	}
	const known = changelogVersions(tree.changelog);
	for (const version of versions) {
		if (!pending.includes(version) && !known.has(version)) {
			problems.push(`${version} is not a version of ${CHANGELOG}`);
		}
	}
	if (owesText(tree, parsed.since) && !versions.includes(tree.version)) {
		problems.push(`release ${tree.version} has Features but no section: run \`/whatsnew release\``);
	}
	if (base !== undefined && tree.text !== null) {
		problems.push(...frozenProblems(tree.text, parsed, base));
	}
	return problems;
}

/** Every rule the tree breaks, a sentence each; `base` adds the frozen-text rule. */
export function checkWhatsNew(tree: Tree, base?: Tree): string[] {
	if (tree.text === null) return [`${FILE} is missing ${HINT}`];
	try {
		return breaches(tree, parseWhatsNew(tree.text), base).map((p) => `${FILE}: ${p} ${HINT}`);
	} catch (error) {
		if (error instanceof WhatsNewError) return [`${FILE}: ${error.message} ${HINT}`];
		throw error;
	}
}

async function read(path: string): Promise<string | null> {
	const file = Bun.file(path);
	return (await file.exists()) ? file.text() : null;
}

async function git(args: string[]): Promise<string | null> {
	const proc = Bun.spawn(['git', ...args], { stdout: 'pipe', stderr: 'pipe' });
	const [out, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
	return code === 0 ? out : null;
}

async function treeOf(at: (path: string) => Promise<string | null>): Promise<Tree> {
	const [text, manifest, changelog] = await Promise.all([at(FILE), at(MANIFEST), at(CHANGELOG)]);
	if (manifest === null || changelog === null) {
		throw new Error(`whatsnew-check: cannot read ${MANIFEST} and ${CHANGELOG}`);
	}
	const released: Record<string, string> = JSON.parse(manifest);
	const version = released['.'];
	if (version === undefined) throw new Error(`whatsnew-check: ${MANIFEST} has no "." entry`);
	return { text, version, changelog };
}

/** Judges the working tree in the current directory, against `baseRef` when given. */
export async function checkWorkingTree(baseRef?: string): Promise<string[]> {
	let base: Tree | undefined;
	if (baseRef !== undefined) {
		if ((await git(['rev-parse', '--verify', `${baseRef}^{commit}`])) === null) {
			throw new Error(`whatsnew-check: cannot read ${baseRef}; fetch it`);
		}
		base = await treeOf((path) => git(['show', `${baseRef}:${path}`]));
	}
	return checkWhatsNew(await treeOf(read), base);
}

if (import.meta.main) {
	const [flag, ref, ...rest] = process.argv.slice(2);
	if (flag !== undefined && (flag !== '--base' || ref === undefined || rest.length > 0)) {
		console.error('usage: whatsnew-check.ts [--base <ref>]');
		process.exit(2);
	}
	const problems = await checkWorkingTree(ref);
	for (const problem of problems) console.error(`whatsnew-check: ${problem}`);
	if (problems.length > 0) process.exit(1);
	console.log('whatsnew-check: ok');
}
