/** A spec document the PR writes: its text at the head and the 1-based line ranges it changes. */
export interface ChangedDoc {
	readonly path: string;
	readonly text: string;
	readonly changed: readonly (readonly [number, number])[];
}

interface Section {
	readonly anchor: string;
	readonly number: string | null;
	readonly first: number;
	readonly last: number;
}

const HEADING = /^(#{1,6})\s+(.*)$/;
const FENCE_LINE = /^\s*(`{3,}(?!.*`)|~{3,})/;

/** The text's lines, those inside code fences blanked so they read as no heading or item. */
function unfenced(text: string): string[] {
	let open: string | null = null;
	return text.split(/\r?\n/).map((line) => {
		const fence = FENCE_LINE.exec(line)?.[1];
		if (open === null) {
			if (fence === undefined) return line;
			open = fence;
		} else if (fence?.startsWith(open)) open = null;
		return '';
	});
}

/** GitHub's anchor for a heading. */
const slug = (heading: string) =>
	heading
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
		.toLowerCase()
		.replace(/[^\p{L}\p{N} _-]/gu, '')
		.trim()
		.replace(/ /g, '-');

function sectionsOf(text: string): Section[] {
	const lines = unfenced(text);
	const headings = lines.flatMap((line, index) => {
		const match = HEADING.exec(line);
		return match ? [{ level: match[1]!.length, title: match[2]!, first: index + 1 }] : [];
	});
	return headings.map(({ level, title, first }, index) => {
		const next = headings.slice(index + 1).find((other) => other.level <= level);
		return {
			anchor: slug(title),
			number: /^§?\s*(\d+(?:\.\d+)+)/.exec(title)?.[1] ?? null,
			first,
			last: next ? next.first - 1 : lines.length
		};
	});
}

const DOC_REF = /(docs\/[\w.\-/]+?\.md)(?:#([\p{L}\p{N}_-]+))?/gu;
const SECTION_NUMBER = /§\s*(\d+(?:\.\d+)+)/g;
const NO_IMPACT = /no spec impact:(?!`)[\s*_]*[\p{L}\p{N}`]/iu;

/** Whether the item names a section (or, without one, a document) the PR changes. */
function linksChange(item: string, docs: readonly ChangedDoc[]): boolean {
	const numbers = [...item.matchAll(SECTION_NUMBER)].map((m) => m[1]);
	return [...item.matchAll(DOC_REF)].some(([, path, anchor]) => {
		const doc = docs.find((d) => d.path === path);
		if (doc === undefined || doc.changed.length === 0) return false;
		const sections = sectionsOf(doc.text);
		const named = sections.filter((s) =>
			anchor === undefined ? numbers.includes(s.number ?? '') : s.anchor === anchor
		);
		if (anchor === undefined && named.length === 0) return true;
		return named.some((s) => doc.changed.some(([from, to]) => from <= s.last && to >= s.first));
	});
}

const DECISIONS = /^(#{1,6})\s*decisions \(self\)/i;
const ITEM = /^( *)(?:[-*+]|\d+[.)])\s+/;
const NONE = /^none\.?$/i;

/** Repeats until stable: removing one comment can join the text around it into another. */
function withoutComments(text: string): string {
	let out = text;
	let before: string;
	do {
		before = out;
		out = out.replace(/<!--[\s\S]*?-->/g, '');
	} while (out !== before);
	return out;
}

/** The top-level list items and paragraphs under `## Decisions (self)`. */
function decisionsIn(body: string): string[] {
	const lines = unfenced(withoutComments(body));
	const start = lines.findIndex((line) => DECISIONS.test(line));
	if (start === -1) return [];
	const level = DECISIONS.exec(lines[start]!)![1]!.length;
	const items: string[] = [];
	/** The open list item's content column, 0 for a paragraph, null when nothing is open. */
	let column: number | null = null;
	let blank = false;
	for (const line of lines.slice(start + 1)) {
		const heading = HEADING.exec(line);
		if (heading && heading[1]!.length <= level) break;
		if (line.trim() === '') {
			blank = true;
			continue;
		}
		const marker = ITEM.exec(line);
		const indent = line.length - line.trimStart().length;
		if (heading) column = null;
		else if (
			column === null ||
			(marker && indent < (column || 4)) ||
			(blank && (column === 0 || indent < column))
		) {
			items.push(line.replace(ITEM, '').trim());
			column = marker ? marker[0].length : 0;
		} else items[items.length - 1] += ` ${line.trim()}`;
		blank = false;
	}
	return items.filter((item) => !NONE.test(item));
}

const shorten = (item: string) => (item.length > 60 ? `${item.slice(0, 60)}…` : item);

/** A sentence per self decision with neither a changed spec section nor a reason (docs/dev/08 §8.10). */
export function decisionProblems(body: string, docs: readonly ChangedDoc[]): string[] {
	return decisionsIn(body)
		.filter((item) => !NO_IMPACT.test(item) && !linksChange(item, docs))
		.map(
			(item) =>
				`Decision "${shorten(item)}" links no spec section this PR changes; change the section it links, or say \`no spec impact: <reason>\` (docs/dev/08 §8.10).`
		);
}

/** New-side line ranges per file of `git diff -U0`; a pure deletion counts the line before it. */
export function parseChangedLines(diff: string): Map<string, [number, number][]> {
	const files = new Map<string, [number, number][]>();
	let ranges: [number, number][] | null = null;
	let header = false;
	for (const line of diff.split('\n')) {
		if (line.startsWith('diff --git ')) {
			header = true;
			ranges = null;
		} else if (header && line.startsWith('+++ b/')) {
			ranges = [];
			files.set(line.slice('+++ b/'.length).replace(/\t$/, ''), ranges);
		}
		const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line);
		if (!hunk) continue;
		header = false;
		const from = Math.max(Number(hunk[1]), 1);
		ranges?.push([from, from + Math.max(Number(hunk[2] ?? 1), 1) - 1]);
	}
	return files;
}
