import { foldName } from '../immich/match';
import type { GiftOccasionPreset } from '../gifts/gifts';
import {
	matchName,
	peopleNamedIn,
	resolvePerson,
	saidIn,
	type NameablePerson,
	type NamedInText,
	type PersonChoice,
	type PersonLink
} from './people';
import type { ItemKind, Proposal, SettledChange } from './proposals';
import {
	ACTION_WORDS,
	RELATIONS,
	type Action,
	type FiledAction,
	type NotYetAction,
	type RawChange
} from './reading';
import { awaitsBirthday, endOf, resolveWhen, type Lies } from './when';
import { readItem } from './writes';

// What Stella makes of the model's reading: people, days, occasions and doubles are worked out here, never by the model (docs/dev/02 §2.28.2–2.28.4).

/** Who the names of a text can mean. */
export interface Household {
	/** Everyone the member may see. */
	people: readonly NameablePerson[];
	/** The links between those the text names, which settle one namesake. */
	links: readonly PersonLink[];
	/** Ids the member already picked: mentions, the anchor, the subjects. */
	named: readonly string[];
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
const LIES: Partial<Record<Action, Lies>> = {
	'todo.add': 'ahead',
	'plan.add': 'ahead',
	'date.add': 'yearly',
	'birthday.set': 'yearly'
};

const ME = /^(me|ich|mir|mich|wir|uns|i|we|us|member|the member)$/i;
const isMe = (name: string | null) => name !== null && ME.test(name.trim());
const PRONOUN = /^(er|sie|es|ihm|ihn|ihr|ihnen|ihre|he|she|him|her|they|them|his)$/i;
const isPronoun = (name: string) => PRONOUN.test(name.trim());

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

/** *Elias und Greta* in one field is a change for each. */
function perPerson(raw: RawChange): RawChange[] {
	const parts = raw.person?.split(/\s+(?:und|and|&)\s+|,\s*/).filter(Boolean) ?? [];
	// *Lea und ich* is about Lea.
	const others = parts.filter((part) => !isMe(part));
	return parts.length > 1 && others.length > 0
		? others.map((person) => ({ ...raw, person }))
		: [raw];
}

/** A full stop after a digit is a date's or an ordinal's, not a sentence's end. */
const SENTENCE_END = /(?<=[!?;])\s+|(?<=(?<!\d)\.)\s+|\n+/;

const isIn = (sentence: string, name: string) =>
	name !== '' && ` ${foldName(sentence)} `.includes(` ${foldName(name)} `);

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
	return (name) => {
		if (!isPronoun(name)) return byName(name);
		const [only, ...more] = names;
		if (only !== undefined && more.length === 0) return byName(only);
		const candidateIds = names.flatMap((other) => {
			const match = matchName(people, other);
			return match.status === 'known' ? [match.id] : match.candidateIds;
		});
		return { status: 'open', said: name, candidateIds: [...new Set(candidateIds)] };
	};
}

const AGE = /\b(\d{1,3})\b/;

const wrote = (choice: PersonChoice) =>
	foldName(choice.said ?? ('written' in choice ? choice.written : '') ?? '');

const sameChoice = (a: PersonChoice, b: PersonChoice) =>
	a.status === 'known'
		? b.status === 'known' && a.id === b.id && wrote(a) === wrote(b)
		: b.status === 'open' && wrote(a) === wrote(b);

const whoIs = (choice: PersonChoice | null) =>
	choice && (choice.status === 'known' ? choice.id : `? ${foldName(choice.said)}`);
const pairOf = ({ person, other }: SettledChange) =>
	JSON.stringify([whoIs(person), whoIs(other)].sort());
/** Two changes alike in this are one: a pasted order lists each product twice, a link is said from both ends. */
const keyOf = (change: SettledChange) =>
	change.action.startsWith('relationship.')
		? `${change.action} ${pairOf(change)}`
		: JSON.stringify([
				change.action,
				whoIs(change.person),
				whoIs(change.other),
				foldName(change.text),
				change.day,
				change.month,
				change.occasion
			]);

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
	const changes = raws.flatMap(perPerson).flatMap((raw): SettledChange[] => {
		const action = ACTION_OF.get(raw.action);
		const nameOf = (said: string | null) =>
			said && (raw.action === 'rename' ? said : (renamed.get(foldName(said)) ?? said));
		const received = action === 'gift.given' && isMe(raw.person) && !isMe(raw.other);
		const personName = nameOf(received ? raw.other : raw.person);
		if (!action || !personName || isMe(personName)) {
			unread++;
			return [];
		}
		// Not said by the member at all, or only in somebody else's words: not theirs, so dropped without a word.
		if (!saidIn(own, personName)) return [];
		const person = resolve(personName);
		// Somebody on record is not new.
		if (action === 'person.add' && person.status === 'known' && !person.said) return [];
		const otherName = received ? null : nameOf(raw.other);
		const named =
			otherName && !isMe(otherName) && saidIn(own, otherName) ? resolve(otherName) : null;
		const isBirthday = action === 'birthday.set';
		const dayIn = (said: string | null) => resolveWhen(said, today, LIES[action] ?? 'behind', null);
		// A bare number is an age, never a day.
		const inText = isBirthday && /\D/.test(raw.text ?? '') ? raw.text : null;
		const when = raw.when ?? inText;
		const { day, month, occasion } = dayIn(when);
		// A number the text's day does not stand without is part of that day, no age.
		const inDay = dayIn(inText).day !== dayIn(inText?.replace(AGE, '') ?? null).day;
		const age = isBirthday && !inDay ? AGE.exec(raw.text ?? '') : null;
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
				occasion: occasion ?? (action === 'gift.given' ? occasionIn(text) : null),
				age: age ? Number(age[1]) : null
			}
		];
	});
	const keys = changes.map(keyOf);
	const kept = changes
		.filter((change, index) => keys.indexOf(keyOf(change)) === index)
		// *Not the brother but the cousin* corrects the link; it is not also taken away.
		.filter(
			(change) =>
				change.action !== 'relationship.remove' ||
				!changes.some(
					(other) => other.action === 'relationship.set' && pairOf(other) === pairOf(change)
				)
		);
	return { people: everyoneIn(kept, own, household), changes: kept, unread };
}

/** Whom the moment is about: the people of its changes, then whoever else the member names outright. */
function everyoneIn(
	changes: readonly SettledChange[],
	own: string,
	{ people, named }: Household
): PersonChoice[] {
	const everyone: PersonChoice[] = [];
	for (const choice of changes.flatMap(({ person, other }) => (other ? [person, other] : [person])))
		if (!everyone.some((seen) => sameChoice(seen, choice))) everyone.push(choice);
	for (const { id } of peopleNamedIn(people, own, named))
		if (!everyone.some((seen) => seen.status === 'known' && seen.id === id))
			everyone.push({ status: 'known', id });
	return everyone;
}

/** The kinds a member can file from here; every other action is said, never turned into one of them. */
const KINDS: Record<FiledAction, ItemKind> = {
	'gift.idea': 'gift',
	'gift.given': 'gift',
	'todo.add': 'todo',
	'note.add': 'note',
	'plan.add': 'plan',
	'date.add': 'date',
	'birthday.set': 'birthday',
	'school.set': 'school'
};

const isFiled = (change: SettledChange): change is SettledChange<FiledAction> =>
	Object.hasOwn(KINDS, change.action);
const isNotYet = (change: SettledChange): change is SettledChange<NotYetAction> => !isFiled(change);
/** A pronoun that fits nobody is no name to say a change of. */
const isNameless = (choice: PersonChoice | null) =>
	choice?.status === 'open' && isPronoun(choice.said);

/** A fact keeps its words of time, which the model takes out of it: *zieht nach Bern (im März)*. */
const noteOf = ({ text, when }: SettledChange) =>
	text && when && !foldName(text).includes(foldName(when)) ? `${text} (${when})` : text;

/** What a yearly day is, by its own name (*Hochzeitstag*) or its words of time. */
function dateKindOf({ text, occasion }: SettledChange, today: string) {
	const said = resolveWhen(text, today, 'yearly', null).occasion ?? occasion;
	return said === 'birthday' || said === 'anniversary' ? said : 'custom';
}

/** The row's text as its kind has it. */
function textOf(change: SettledChange, kind: ItemKind): string {
	if (kind === 'note') return noteOf(change);
	// A date's own words may stand where its time does: *Hochzeitstag*.
	return kind === 'date' ? change.text || (change.when ?? '') : change.text;
}

/** The changes as rows to tick, those Stella cannot make yet, and how many did not make a row. */
export function proposalsOf(
	changes: readonly SettledChange[],
	today: string
): { proposals: Proposal[]; notYet: SettledChange<NotYetAction>[]; unread: number } {
	const proposals: Proposal[] = [];
	let unread = 0;
	for (const change of changes.filter(isFiled)) {
		const { action, person, other, day, month, when, occasion, age } = change;
		const kind = KINDS[action];
		const given = action === 'gift.given';
		const item = readItem(
			{
				kind,
				text: textOf(change, kind),
				// A given gift's day waits for the recipient's birthday (`datedProposal`).
				day: given ? null : (day ?? (kind === 'todo' && month ? endOf(month) : null)),
				month,
				when,
				dateKind: dateKindOf(change, today),
				given,
				occasion,
				age
			},
			today
		);
		if (!item) {
			unread++;
			continue;
		}
		const waits = LIES[action] === 'ahead' && awaitsBirthday(when, today);
		proposals.push({
			...item,
			when: waits ? when : item.when,
			key: String(proposals.length),
			person,
			giver: given ? other : null,
			dated: null,
			previous: null
		});
	}
	const asked = changes.filter(isNotYet);
	const notYet = asked.filter(({ person, other }) => !isNameless(person) && !isNameless(other));
	return { proposals, notYet, unread: unread + asked.length - notYet.length };
}
