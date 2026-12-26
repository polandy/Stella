import { foldName } from '../immich/match';
import { capitalisedIfTypedLowercase, splitTypedName } from '../people/new-person';

// Stella matches the name as written, a small slip included, and never guesses between two (docs/dev/02 §2.28.3).

/** A person the member may see, with the names they can be called by. */
export interface NameablePerson {
	id: string;
	displayName: string;
	firstName: string | null;
	lastName: string | null;
	nickname: string | null;
	formerName: string | null;
}

/** Who a proposal is about: settled, or open with whoever the name could be. */
export type PersonChoice =
	| {
			status: 'known';
			id: string;
			/** What was written, only when a slip was corrected. */
			said?: string;
			/** The name as written, when it is shared or no part of the shown one. */
			written?: string;
			/** A link to someone else in the sentence picked this namesake. */
			tied?: true;
			/** Whom else it could have been, offered when the member changes it. */
			candidateIds?: string[];
	  }
	| { status: 'open'; said: string; candidateIds: string[] };

/** What a change set calls somebody it adds itself, until the server has their id. */
const NEW_PREFIX = 'new:';
export const isNewPersonId = (id: string) => id.startsWith(NEW_PREFIX);

/** Whether Stella settled on someone the words alone do not prove. */
export const isGuessed = (choice: PersonChoice) =>
	choice.status === 'known' && (choice.said !== undefined || choice.tied === true);

/** A link between two people the member may see. */
export interface PersonLink {
	a: string;
	b: string;
}

/** The other people named beside a name, and the links that may tie one of its namesakes to them. */
export interface Tie {
	others: readonly string[];
	links: readonly PersonLink[];
}

/** Settled, settled past a typing slip, or open among those it could be. */
export type Match =
	{ status: 'known'; id: string; corrected: boolean } | { status: 'open'; candidateIds: string[] };

/** How many near names a choice offers at most. */
const NEAR_CANDIDATES = 5;

/** Every way the person can be called, folded: whole names and single ones, and each whole name run together as a mention handle (`@AnnaMuster`) writes it. */
function namesOf(person: NameablePerson): Set<string> {
	const fold = (value: string | null) => (value ? foldName(value) : '');
	const [first, last, nick, former, shown] = [
		fold(person.firstName),
		fold(person.lastName),
		fold(person.nickname),
		fold(person.formerName),
		fold(person.displayName)
	];
	const names = [
		shown,
		first,
		last,
		nick,
		former,
		first && last ? `${first} ${last}` : '',
		nick && last ? `${nick} ${last}` : '',
		first && former ? `${first} ${former}` : '',
		...shown.split(' ')
	].filter(Boolean);
	return new Set([...names, ...names.map((name) => name.replaceAll(' ', ''))]);
}

/** Shortest name whose genitive counts, so *als* does not mean Al. */
const MIN_GENITIVE_NAME = 3;

/** The single words a person may be called by, folded. */
function wordsOf(person: NameablePerson): Set<string> {
	return new Set([...namesOf(person)].flatMap((name) => name.split(' ')));
}

/**
 * The people the text may mean: those already linked, and those one of whose names a word of the
 * text is, or is the genitive of. Only the evaluation's `json-people` asks: *Sort it out* sends no
 * names at all (docs/dev/02 §2.28.9).
 */
export function peopleTheTextMayMean<P extends NameablePerson>(
	people: readonly P[],
	text: string,
	named: readonly string[]
): P[] {
	const words = new Set(foldName(text).split(' ').filter(Boolean));
	const said = (name: string) =>
		words.has(name) || (name.length >= MIN_GENITIVE_NAME && words.has(`${name}s`));
	return people.filter((person) => named.includes(person.id) || [...wordsOf(person)].some(said));
}

/** Whether the text says the name at all: a person the text never names is the model's invention. */
export function saidIn(text: string, name: string): boolean {
	const words = foldName(text).split(' ');
	return foldName(name)
		.split(' ')
		.some((part) =>
			words.some((word) => word.startsWith(part) || (part.startsWith(word) && word.length > 2))
		);
}

/** Someone the text names, with the words that do. */
export interface NamedInText {
	name: string;
	id: string;
}

/** The most words a name in a text is looked for in. */
const MAX_NAME_WORDS = 4;

/** The people a text names outright, in its order: by a first, nick or whole name or its handle, with a capital. A last name alone is too often a plain word (*Keller*), and a name several share names only the one already picked. */
export function peopleNamedIn(
	people: readonly NameablePerson[],
	text: string,
	named: readonly string[]
): NamedInText[] {
	const idsByName = new Map<string, Set<string>>();
	for (const { id, displayName, firstName, lastName, nickname } of people) {
		const whole = firstName && lastName ? `${firstName} ${lastName}` : '';
		for (const name of [displayName, whole, firstName, nickname].map((n) => foldName(n ?? '')))
			for (const key of [name, name.replaceAll(' ', '')])
				if (key) idsByName.set(key, (idsByName.get(key) ?? new Set()).add(id));
	}
	const words = text.match(/[\p{L}\p{N}]+/gu) ?? [];
	const found: NamedInText[] = [];
	for (let at = 0; at < words.length; at++) {
		if (!/^\p{Lu}/u.test(words[at] ?? '')) continue;
		for (let count = MAX_NAME_WORDS; count > 0; count--) {
			const name = words.slice(at, at + count).join(' ');
			const folded = foldName(name);
			const ids = [
				...(idsByName.get(folded) ??
					(folded.endsWith('s') ? idsByName.get(folded.slice(0, -1)) : undefined) ??
					[])
			];
			if (ids.length === 0) continue;
			const picked = ids.filter((id) => named.includes(id));
			const [id] = ids.length === 1 ? ids : picked.length === 1 ? picked : [];
			if (id && !found.some((seen) => seen.id === id)) found.push({ name, id });
			at += count - 1;
			break;
		}
	}
	return found;
}

/** Whether `said` is one of the person's names. */
export function isCalled(person: NameablePerson, said: string): boolean {
	const folded = foldName(said);
	return folded !== '' && namesOf(person).has(folded);
}

/** Edits between two words, a swap of neighbours counting as one. */
export function slips(a: string, b: string): number {
	const rows = Array.from({ length: a.length + 1 }, (_, i) => [
		i,
		...Array<number>(b.length).fill(0)
	]);
	for (let j = 0; j <= b.length; j++) rows[0]![j] = j;
	for (let i = 1; i <= a.length; i++)
		for (let j = 1; j <= b.length; j++) {
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
				best = Math.min(best, rows[i - 2]![j - 2]! + 1);
			rows[i]![j] = best;
		}
	return rows[a.length]![b.length]!;
}

/** Letters that sound alike written one way, so *Sofie* and *Sophie* are no slip at all. */
const sounded = (folded: string) =>
	folded
		.replace(/ph/g, 'f')
		.replace(/th/g, 't')
		.replace(/ck/g, 'k')
		.replace(/y/g, 'i')
		.replace(/(\p{L})\1/gu, '$1');

/** How many slips a word of this length may hold and still be meant. */
const allowed = (length: number) => (length <= 3 ? 0 : length <= 5 ? 1 : 2);

function near(said: string, name: string): number | null {
	const count = slips(sounded(said), sounded(name));
	return count <= allowed(Math.min(said.length, name.length)) ? count : null;
}

/** The slips it takes to read `said` as this person: every word must be near one of their names. */
function distance(said: string, person: NameablePerson): number | null {
	const names = [...wordsOf(person)];
	let total = 0;
	for (const word of said.split(' ')) {
		const counts = names.map((name) => near(word, name)).filter((n) => n !== null);
		if (counts.length === 0) return null;
		total += Math.min(...counts);
	}
	return total;
}

/** Everyone near enough to the folded name, nearest first. */
function nearRanked(people: readonly NameablePerson[], folded: string) {
	return people
		.flatMap((person) => {
			const count = distance(folded, person);
			return count === null ? [] : [{ id: person.id, slips: count }];
		})
		.sort((a, b) => a.slips - b.slips);
}

/** *@Anna*, *Hans's*: the name with its handle sign and apostrophe ending taken off. */
const bare = (said: string) =>
	said
		.trim()
		.replace(/^@/, '')
		.replace(/['’]s?$/u, '')
		.trim();

/** Whose name `said` is, as written or in its genitive. */
function exactFits<P extends NameablePerson>(people: readonly P[], said: string): P[] {
	const fits = people.filter((person) => isCalled(person, said));
	if (fits.length > 0 || !/s$/i.test(said)) return fits;
	return people.filter((person) => isCalled(person, said.slice(0, -1)));
}

/** The only one of `fits` linked to one of the other people named, or null. */
function tiedOf(fits: readonly NameablePerson[], tie: Tie | undefined): string | null {
	if (!tie) return null;
	const linked = fits.filter((person) =>
		tie.links.some(
			({ a, b }) =>
				(a === person.id && tie.others.includes(b)) || (b === person.id && tie.others.includes(a))
		)
	);
	return linked.length === 1 ? linked[0]!.id : null;
}

/** The first rule that fits decides (docs/dev/02 §2.28.3); two that fit equally stay open. */
export function matchName(people: readonly NameablePerson[], raw: string, tie?: Tie): Match {
	const said = bare(raw);
	const folded = foldName(said);
	if (!folded) return { status: 'open', candidateIds: [] };
	const fits = exactFits(people, said);
	if (fits.length === 1) return { status: 'known', id: fits[0]!.id, corrected: false };
	if (fits.length > 1) {
		const tied = tiedOf(fits, tie);
		return tied
			? { status: 'known', id: tied, corrected: false }
			: { status: 'open', candidateIds: fits.map((person) => person.id) };
	}
	const nearOnes = nearRanked(people, folded);
	const best = nearOnes.filter((row) => row.slips === nearOnes[0]?.slips);
	// A whole name with one nearest person is sure enough to settle and show; a first name is not.
	return best.length === 1 && folded.includes(' ')
		? { status: 'known', id: best[0]!.id, corrected: true }
		: { status: 'open', candidateIds: idsOfNearest(nearOnes) };
}

const idsOfNearest = (ranked: readonly { id: string }[]) =>
	ranked.slice(0, NEAR_CANDIDATES).map((row) => row.id);

/** Whether `name` is the shown name, a run of its words, or its mention handle. */
function isPartOf(name: string, shown: string) {
	const [part, whole] = [foldName(name), foldName(shown)];
	return ` ${whole} `.includes(` ${part} `) || part === whole.replaceAll(' ', '');
}

/** Whom a name means; `named` are people already picked in the text, who come before every other rule for a name that fits several. */
export function resolvePerson(
	people: readonly NameablePerson[],
	named: readonly string[],
	said: string,
	tie?: Tie
): PersonChoice {
	const written = said.trim();
	const name = bare(written);
	const fits = exactFits(people, name);
	const ids = fits.map((p) => p.id);
	// The name the fits go by: the genitive ending dropped where only that fits.
	const base = fits.some((p) => isCalled(p, name)) ? name : name.slice(0, -1);
	const known = (id: string, tied = false): PersonChoice => {
		const shown = fits.find((p) => p.id === id)?.displayName ?? '';
		return {
			status: 'known',
			id,
			...(ids.length === 1 && isPartOf(base, shown) ? {} : { written: base }),
			...(tied ? { tied: true as const } : {}),
			...(ids.length > 1 ? { candidateIds: ids } : {})
		};
	};
	const picked = ids.filter((id) => named.includes(id));
	if (picked.length === 1) return known(picked[0]!);
	const match = matchName(people, written, tie);
	if (match.status === 'open')
		return { status: 'open', said: written, candidateIds: match.candidateIds };
	return match.corrected
		? {
				status: 'known',
				id: match.id,
				said: written,
				candidateIds: idsOfNearest(nearRanked(people, foldName(name)))
			}
		: known(match.id, ids.length > 1);
}

/** The id a new person goes by, one per name however it is written. */
export const newPersonId = (said: string) => `${NEW_PREFIX}${foldName(bare(said))}`;

/** First and last name as a new person's are read from the name said. */
export function newPersonName(said: string) {
	const { firstName, lastName } = splitTypedName(bare(said));
	return {
		firstName: capitalisedIfTypedLowercase(firstName),
		lastName: capitalisedIfTypedLowercase(lastName)
	};
}

/** A whole name nobody is near to: proposed as a new person without being asked. */
export const isProposedNew = (choice: PersonChoice): boolean =>
	choice.status === 'open' &&
	choice.candidateIds.length === 0 &&
	newPersonName(choice.said).lastName !== '';

/** What a sentence calls somebody: their first name where it is known. */
export function calledBy(
	id: string,
	names: Readonly<Record<string, string>>,
	candidates: readonly { id: string; firstName: string | null }[]
): string {
	const added = isNewPersonId(id) ? names[id]?.split(' ')[0] : null;
	return added ?? candidates.find((one) => one.id === id)?.firstName ?? names[id] ?? id;
}
