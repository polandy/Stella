// The reader of `whatsnew.md` (docs/dev/09 §9.1), shared by the check and the app.

export interface Point {
	readonly title: string;
	readonly sentence: string;
	readonly place: string;
}

export interface Release {
	readonly version: string;
	/** Points per language; empty for a release without visible news. */
	readonly points: Readonly<Record<string, readonly Point[]>>;
}

export interface WhatsNew {
	readonly languages: readonly string[];
	readonly since: string;
	readonly releases: readonly Release[];
}

export class WhatsNewError extends Error {}

export const MAX_POINTS = 5;
export const MAX_CHARS = 160;

const VERSION = /^\d+\.\d+\.\d+$/;
const NOTHING = /^nothing visible: \S/;
const POINT = /^- \*\*([^*]+)\*\* ([^`]+?) `([^`]+)`$/;

/** Whether `text` is an `X.Y.Z` version. */
export const isVersion = (text: string): boolean => VERSION.test(text);

/** Orders two `X.Y.Z` versions by their numbers. */
export function compareVersions(a: string, b: string): number {
	const [left, right] = [a, b].map((version) => version.split('.').map(Number));
	for (let part = 0; part < 3; part++) {
		const difference = (left?.[part] ?? 0) - (right?.[part] ?? 0);
		if (difference !== 0) return difference;
	}
	return 0;
}

function fail(message: string): never {
	throw new WhatsNewError(message);
}

function headerValue(lines: readonly string[], index: number, key: string, shape: RegExp): string {
	const value = lines[index]?.startsWith(`${key}: `) ? lines[index].slice(key.length + 2) : '';
	if (!shape.test(value)) fail(`line ${index + 1}: expected "${key}: ..."`);
	return value;
}

function parsePoint(line: string, version: string): Point {
	const match =
		POINT.exec(line) ??
		fail(`${version}: "${line}" is not a point: - **Title.** Sentence. \`Place\``);
	const [title = '', sentence = '', place = ''] = match.slice(1);
	const text = `${title} ${sentence} ${place}`;
	if (/:\/\/|www\.|\]\(/.test(text)) fail(`${version}: no links in "${line}"`);
	if (/#\d/.test(text)) fail(`${version}: no issue numbers in "${line}"`);
	if (/[*[\]<]|__/.test(text)) fail(`${version}: no other Markdown in "${line}"`);
	if (place.split(' > ').some((label) => label.trim() !== label || /^$|>/.test(label))) {
		fail(`${version}: the labels of "${place}" are joined by " > "`);
	}
	const length = [...`${title} ${sentence}`].length;
	if (length > MAX_CHARS) {
		fail(`${version}: ${length} characters before the place, at most ${MAX_CHARS}`);
	}
	return { title, sentence, place };
}

function parseRelease(
	version: string,
	body: readonly string[],
	languages: readonly string[]
): Release {
	if (body.some((line) => NOTHING.test(line))) {
		if (body.length > 1) fail(`${version}: "nothing visible" stands alone`);
		return { version, points: {} };
	}
	if (body.length === 0) fail(`${version}: neither points nor "nothing visible: <reason>"`);
	const points: Record<string, Point[]> = {};
	let block: Point[] | null = null;
	for (const line of body) {
		if (line.startsWith('### ')) {
			const language = line.slice(4);
			if (!languages.includes(language))
				fail(`${version}: "${line}" is not a language of this file`);
			if (Object.hasOwn(points, language)) fail(`${version}: "${line}" appears twice`);
			block = points[language] = [];
		} else {
			if (block === null) fail(`${version}: "${line}" stands before the first \`###\` block`);
			block.push(parsePoint(line, version));
		}
	}
	const counts = languages.map((language) => {
		const list = points[language] ?? fail(`${version}: no \`### ${language}\` block`);
		if (list.length < 1 || list.length > MAX_POINTS) {
			fail(`${version}: \`### ${language}\` needs 1 to ${MAX_POINTS} points, got ${list.length}`);
		}
		return list.length;
	});
	if (new Set(counts).size > 1) {
		const listed = languages.map((language, i) => `${language} ${counts[i]}`).join(', ');
		fail(`${version}: the languages have different numbers of points (${listed})`);
	}
	return { version, points };
}

/** Reads the whole file, throwing a `WhatsNewError` at the first breach of its grammar. */
export function parseWhatsNew(text: string): WhatsNew {
	const lines = text.split('\n').map((line) => line.trimEnd());
	if (lines[0] !== "# What's new") fail('line 1: expected "# What\'s new"');
	const languages = headerValue(lines, 1, 'languages', /^[a-z]{2}(, [a-z]{2})*$/).split(', ');
	const since = headerValue(lines, 2, 'since', VERSION);

	const sections: { version: string; body: string[] }[] = [];
	lines.slice(3).forEach((line, index) => {
		if (line === '') return;
		if (line.startsWith('## ')) {
			const version = line.slice(3);
			if (!VERSION.test(version)) {
				fail(`line ${index + 4}: "${line}" is not a \`## <version>\` heading`);
			}
			sections.push({ version, body: [] });
			return;
		}
		const section = sections.at(-1) ?? fail(`line ${index + 4}: "${line}" belongs to no section`);
		section.body.push(line);
	});

	const releases = sections.map(({ version, body }) => parseRelease(version, body, languages));
	return { languages, since, releases };
}

/** The app's reading: a file it cannot read is no news, never a broken page. */
export function readWhatsNew(text: string): WhatsNew | null {
	try {
		return parseWhatsNew(text);
	} catch (error) {
		if (error instanceof WhatsNewError) return null;
		throw error;
	}
}
