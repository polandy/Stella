import { foldName } from '../immich/match';
import type { GiftOccasionPreset } from '../gifts/gifts';
import {
	isProposedNew,
	matchName,
	peopleNamedIn,
	resolvePerson,
	saidIn,
	type NameablePerson,
	type NamedInText,
	type PersonChoice,
	type PersonLink
} from './people';
import { isIn, SENTENCE_END, sentenceOf, whoIs } from './person-proposals';
import type { SettledChange } from './proposals';
import { ageIn } from './age';
import { ACTION_WORDS, RELATIONS, type Action, type RawChange } from './reading';
import { inverseOf } from './relations';
import { resolveWhen, type Lies } from './when';
import { grouped, NOBODY_ID, stockChange, turnedAssign } from './settle-added';

export { NOBODY_ID };

// What Stella makes of the model's reading: people, days, occasions and doubles are worked out here, never by the model (docs/dev/02 §2.28.2–2.28.4).

/** Who the names of a text can mean. */
export interface Household {
	/** Everyone the member may see. */
	people: readonly NameablePerson[];
	/** The links between those the text names, which settle one namesake. */
	links: readonly PersonLink[];
	/** Ids the member already picked: mentions, the anchor, the subjects. */
	named: readonly string[];
	/** The member's own person, whom *ich* means in a link. */
	selfId?: string | null;
}

export interface Settled {
	/** Everyone the moment is about, those with a change first, each once. */
	people: PersonChoice[];
	changes: SettledChange[];
	/** Changes with an unknown action, or without the person they need. */
	unread: number;
}

const ACTION_OF = new Map<string, Action>(Object.entries(ACTION_WORDS));

/** Which way each action's words of time look; every other one happened. */
export const LIES: Partial<Record<Action, Lies>> = {
	'todo.add': 'ahead',
	'plan.add': 'ahead',
	'date.add': 'yearly',
	'birthday.set': 'yearly',
	'todo.edit': 'ahead',
	'plan.edit': 'ahead',
	'plan.book': 'ahead'
};

const ME = /^(me|ich|mir|mich|wir|uns|i|we|us|member|the member)$/i;
const isMe = (name: string | null) => name !== null && ME.test(name.trim());
const PRONOUN = /^(er|sie|es|ihm|ihn|ihr|ihnen|ihre|he|she|him|her|they|them|his)$/i;
export const isPronoun = (name: string) => PRONOUN.test(name.trim());

/** Whether an open name may be added as a new person; a pronoun is no name. */
export const mayBeAddedAsNew = (choice: PersonChoice) =>
	choice.status === 'open' && !isPronoun(choice.said);

/** Stretches in quotes or braces. */
const QUOTED = /"[^"]*"|„[^“"]*[“"]|“[^”]*”|«[^»]*»|\{[^}]*\}/gu;
/** From so many words on a quotation is somebody else's text, or a program's; a shorter one is a title. */
const QUOTATION_WORDS = 4;
/** The text without its longer quotations: what the member says themselves. */
const ownWords = (text: string) =>
	text.replace(QUOTED, (span) =>
		foldName(span).split(' ').length >= QUOTATION_WORDS ? ' ' : span
	);

const OCCASIONS: readonly [RegExp, GiftOccasionPreset][] = [
	[/\b(zu|an|for|at)\s+(weihnacht|christmas|xmas)/i, 'christmas'],
	[
		/\b(zum|zu (?:sein|ihr|dein)em|for (?:his|her|their|the)|for \S+['’]s?)\s+(?:\d+\.\s+)?(geburtstag|birthday)/i,
		'birthday'
	],
	[/\b(zum|for (?:his|her|their|the))\s+(hochzeitstag|jahrestag|anniversary)/i, 'anniversary']
];
/** The one occasion the text names, when the model's words of time leave it out (*heute zum Geburtstag*). */
function occasionIn(text: string): GiftOccasionPreset | null {
	const named = OCCASIONS.filter(([words]) => words.test(text));
	return named.length === 1 ? (named[0]?.[1] ?? null) : null;
}

const isLink = (action: string) => action.startsWith('relationship.');
const partsOf = (names: string | null) =>
	names?.split(/\s+(?:und|and|&)\s+|,\s*/).filter(Boolean) ?? [];

/** *Lea und Ben* with nobody else are the two ends of one link; *Nora und Felix* at its other end are a link each. */
function perPair(raw: RawChange): RawChange[] {
	const people = partsOf(raw.person);
	const [person = null, other = null] = people;
	if (!raw.other) return people.length === 2 ? [{ ...raw, person, other }] : [raw];
	return people.flatMap((one) =>
		partsOf(raw.other).map((two) => ({ ...raw, person: one, other: two }))
	);
}

/** *Rosa und Ben* as givers: the names, and whether the member gives with them. */
function giversIn(said: string | null) {
	const parts = partsOf(said);
	const others = parts.filter((part) => !isMe(part));
	return { names: others, withUs: others.length > 0 && others.length < parts.length };
}

/** *Elias und Greta* in one field is a change for each. */
function perPerson(raw: RawChange): RawChange[] {
	if (isLink(ACTION_OF.get(raw.action) ?? '')) return perPair(raw);
	const parts = partsOf(raw.person);
	// *Lea und ich* is about Lea.
	const others = parts.filter((part) => !isMe(part));
	return parts.length > 1 && others.length > 0
		? others.map((person) => ({ ...raw, person }))
		: [raw];
}

/** The other people of the sentences that say `name`. */
function othersBeside(text: string, name: string, sure: readonly NamedInText[]): string[] {
	const sentences = text.split(SENTENCE_END).filter((sentence) => isIn(sentence, name));
	return sure
		.filter((other) => sentences.some((sentence) => isIn(sentence, other.name)))
		.map((other) => other.id);
}

/** The new name of somebody renamed in this answer still means that person (*heisst jetzt Lea Meier, ihre Mail ist …*). */
function renamedIn(raws: readonly RawChange[]): Map<string, string> {
	return new Map(
		raws.flatMap(({ action, person, text }): [string, string][] =>
			action === 'rename' && person && text
				? [
						[foldName(text), person],
						[foldName(`${person.split(' ')[0]} ${text}`), person]
					]
				: []
		)
	);
}

/** Settles any name of the answer: the member's pick first, then the name rules, a pronoun on the one person named. */
function resolverFor(
	raws: readonly RawChange[],
	text: string,
	{ people, links, named }: Household
): (name: string) => PersonChoice {
	const names = [
		...new Map(
			raws
				.flatMap(({ person, other }) => [person, other])
				.filter((name): name is string => name !== null && !isPronoun(name) && !isMe(name))
				.map((name) => [foldName(name), name])
		).values()
	];
	// Settled without any link first: only those can tie a namesake.
	const sure = [
		...names.flatMap((name): NamedInText[] => {
			const choice = resolvePerson(people, named, name);
			return choice.status === 'known' ? [{ name, id: choice.id }] : [];
		}),
		...peopleNamedIn(people, ownWords(text), named)
	];
	const byName = (name: string) =>
		resolvePerson(people, named, name, { others: othersBeside(text, name, sure), links });
	const wholeNew = names.filter((name) => isProposedNew(byName(name)));
	/** A first name alone means the one new person of that first name the text gives. */
	const asWritten = (name: string) => {
		const same = wholeNew.filter((whole) => foldName(whole).split(' ')[0] === foldName(name));
		const [only, ...more] = same;
		const choice = byName(name);
		const nobody = choice.status === 'open' && choice.candidateIds.length === 0;
		return nobody && only !== undefined && more.length === 0 ? byName(only) : choice;
	};
	return (name) => {
		if (!isPronoun(name)) return asWritten(name);
		const [only, ...more] = names;
		if (only !== undefined && more.length === 0) return asWritten(only);
		const candidateIds = names.flatMap((other) => {
			const match = matchName(people, other);
			return match.status === 'known' ? [match.id] : match.candidateIds;
		});
		return { status: 'open', said: name, candidateIds: [...new Set(candidateIds)] };
	};
}

const wrote = (choice: PersonChoice) =>
	foldName(choice.said ?? ('written' in choice ? choice.written : '') ?? '');

const sameChoice = (a: PersonChoice, b: PersonChoice) =>
	a.status === 'known'
		? b.status === 'known' && a.id === b.id && wrote(a) === wrote(b)
		: b.status === 'open' && wrote(a) === wrote(b);

const pairOf = ({ person, other }: SettledChange) =>
	JSON.stringify([whoIs(person), whoIs(other)].sort());
/** A link's word as told from the end that sorts first, so both ends tell the same. */
const relationOf = ({ person, other, relation }: SettledChange) =>
	relation && (whoIs(person) ?? '') > (whoIs(other) ?? '') ? inverseOf(relation) : relation;
/** Two changes alike in this are one: a pasted order lists each product twice, a link is said from both ends. */
const keyOf = (change: SettledChange) =>
	isLink(change.action)
		? `${change.action} ${pairOf(change)} ${relationOf(change)}`
		: JSON.stringify([
				change.action,
				whoIs(change.person),
				whoIs(change.other),
				foldName(change.text),
				change.day,
				change.month,
				change.occasion
			]);

/** *Not the brother but the cousin* corrects the link: it is not also taken away. */
function corrected(changes: readonly SettledChange[]): SettledChange[] {
	const removals = changes.filter(({ action }) => action === 'relationship.remove');
	const sets = changes.filter(({ action }) => action === 'relationship.set');
	const removalFor = (set: SettledChange) => removals.find((one) => pairOf(one) === pairOf(set));
	return changes
		.filter((one) => !removals.includes(one) || !sets.some((set) => pairOf(set) === pairOf(one)))
		.map((change) => {
			if (!sets.includes(change)) return change;
			const removal = removalFor(change);
			// Of two links said at once only the first replaces the one taken back.
			if (!removal?.relation || sets.find((set) => removalFor(set) === removal) !== change)
				return change;
			const told = whoIs(removal.person) === whoIs(change.person);
			return { ...change, instead: told ? removal.relation : inverseOf(removal.relation) };
		});
}

/** The changes Stella makes of the model's answer to `text`, read on `today` (`YYYY-MM-DD`). */
export function settle(
	raws: readonly RawChange[],
	text: string,
	today: string,
	household: Household
): Settled {
	const own = ownWords(text);
	const resolve = resolverFor(raws, text, household);
	const renamed = renamedIn(raws);
	let unread = 0;
	const changes = raws.flatMap(perPerson).flatMap((said): SettledChange[] => {
		let raw = said;
		let action = ACTION_OF.get(raw.action);
		// A purchase that names a person is theirs, not stock.
		if (action === 'stock.add' && raw.person && saidIn(own, raw.person)) {
			raw = { ...raw, action: 'gift_bought' };
			action = 'gift.bought';
		}
		if (action === 'gift.assign') raw = turnedAssign(raw, own);
		const nameOf = (said: string | null) =>
			said && (raw.action === 'rename' ? said : (renamed.get(foldName(said)) ?? said));
		const received = action === 'gift.given' && isMe(raw.person) && !isMe(raw.other);
		if (action === 'stock.add') return stockChange(raw, today);
		const personName = nameOf(received ? raw.other : raw.person);
		const self: PersonChoice | null =
			action && isLink(action) && household.selfId
				? { status: 'known', id: household.selfId }
				: null;
		if (!action || !personName || (isMe(personName) && !self)) {
			unread++;
			return [];
		}
		// Not said by the member at all, or only in somebody else's words: not theirs, so dropped without a word.
		if (!isMe(personName) && !saidIn(own, personName)) return [];
		const person = isMe(personName) && self ? self : resolve(personName);
		// Whom the name rules find, or could, is not new.
		const found = person.status === 'known' || person.candidateIds.length > 0;
		if (action === 'person.add' && found) return [];
		const several = action === 'gift.given' || action === 'gift.assign';
		const givers = several && !received ? giversIn(raw.other) : null;
		const otherName = received ? null : nameOf(givers ? (givers.names[0] ?? null) : raw.other);
		const choiceOf = (name: string) =>
			isMe(name) ? self : saidIn(own, name) ? resolve(name) : null;
		const named = otherName ? choiceOf(otherName) : null;
		const coGivers = (givers?.names.slice(1) ?? [])
			.map((name) => choiceOf(nameOf(name) ?? name))
			.filter((choice): choice is PersonChoice => !!choice && whoIs(choice) !== whoIs(person));
		// Somebody has to give what the member assigns.
		if (action === 'gift.assign' && (!named || whoIs(named) === whoIs(person))) {
			unread++;
			return [];
		}
		const isBirthday = action === 'birthday.set';
		const dayIn = (said: string | null) => resolveWhen(said, today, LIES[action] ?? 'behind', null);
		// A bare number is an age, never a day.
		const inText = isBirthday && /\D/.test(raw.text ?? '') ? raw.text : null;
		const when = raw.when ?? inText;
		const { day, month, occasion } = dayIn(when);
		const age = isBirthday ? ageIn(raw.text ?? '', (said) => dayIn(said).day) : null;
		return [
			{
				action: received ? 'gift.received' : action,
				person,
				// Nobody gives themselves a gift or is their own relative.
				other: named && whoIs(named) === whoIs(person) ? null : named,
				relation: RELATIONS.find((word) => word === raw.relation) ?? null,
				text: raw.text ?? '',
				when,
				day,
				month,
				occasion:
					occasion ??
					(action === 'gift.given' || action === 'stock.assign' ? occasionIn(text) : null),
				age,
				said: sentenceOf(own, raw.text ?? '', personName),
				...(coGivers.length > 0 && { coGivers }),
				...(givers?.withUs && { withUs: true })
			}
		];
	});
	const keys = changes.map(keyOf);
	const once = changes.filter((change, index) => keys.indexOf(keyOf(change)) === index);
	const kept = grouped(corrected(once));
	// A link taken back without its word, beside another one said, could mean any of the two.
	unread += once.filter(
		(one) => one.action === 'relationship.remove' && !one.relation && !kept.includes(one)
	).length;
	return { people: everyoneIn(kept, own, household), changes: kept, unread };
}

/** Whom the moment is about: the people of its changes, then whoever else the member names outright. */
function everyoneIn(
	changes: readonly SettledChange[],
	own: string,
	{ people, named }: Household
): PersonChoice[] {
	const everyone: PersonChoice[] = [];
	const mentioned = changes.flatMap(({ person, other, together = [], coGivers = [] }) =>
		[person, ...(other ? [other] : []), ...together, ...coGivers].filter(
			(choice) => whoIs(choice) !== NOBODY_ID
		)
	);
	for (const choice of mentioned)
		if (!everyone.some((seen) => sameChoice(seen, choice))) everyone.push(choice);
	// A new person's first name is not somebody on record who goes by it.
	const rest = everyone
		.filter((choice) => choice.status === 'open')
		.filter(isProposedNew)
		.reduce((left, choice) => left.replaceAll(choice.said, ' '), own);
	for (const { id } of peopleNamedIn(people, rest, named))
		if (!everyone.some((seen) => seen.status === 'known' && seen.id === id))
			everyone.push({ status: 'known', id });
	return everyone;
}
