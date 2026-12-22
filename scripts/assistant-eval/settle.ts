import { foldName } from '../../src/lib/immich/match';
import type { Action, Expected } from './cases';
import { resolveWhen, type Lies } from '../../src/lib/assistant/when';
import { LINKS, PEOPLE, type Relation } from './household';
import { matchName, type Match } from '../../src/lib/assistant/people';

// What Stella makes of the model's reading: people, days, occasions and add-or-change are worked out here, never by the model.

/** One change as the variants compare it: ids for settled people, a list of candidates for open ones. */
export interface Actual {
	action: Action;
	person: Match | null;
	other: Match | null;
	relation: Relation | null;
	text: string;
	day: string | null;
	occasion: Expected['occasion'];
}

/** The model's vocabulary, each word one of the app's actions. */
export const ACTION_WORDS = {
	gift_given: 'gift.given',
	gift_wish: 'gift.idea',
	gift_bought: 'gift.bought',
	gift_remove: 'gift.remove',
	todo_add: 'todo.add',
	todo_done: 'todo.done',
	todo_remove: 'todo.remove',
	note_add: 'note.add',
	note_remove: 'note.remove',
	outing_add: 'plan.add',
	outing_done: 'plan.done',
	outing_remove: 'plan.remove',
	yearly_date_add: 'date.add',
	yearly_date_remove: 'date.remove',
	birthday_set: 'birthday.set',
	school_set: 'school.set',
	rename: 'name.set',
	contact_set: 'field.set',
	contact_remove: 'field.remove',
	person_add: 'person.add',
	person_died: 'person.died',
	person_archive: 'person.archive',
	person_delete: 'person.delete',
	person_merge: 'person.merge',
	relation_set: 'relationship.set',
	relation_ended: 'relationship.end',
	relation_remove: 'relationship.remove',
	circle_join: 'circle.join',
	circle_leave: 'circle.leave',
	tag_add: 'tag.add',
	tag_remove: 'tag.remove'
} as const satisfies Record<string, Action>;
export type ActionWord = keyof typeof ACTION_WORDS;

/** One change as the model writes it: names and times in the text's own words. */
export interface RawChange {
	action: string;
	person: string | null;
	other: string | null;
	relation: string | null;
	text: string | null;
	when: string | null;
}

/** The household as the app's name rules read it. */
const ROSTER = PEOPLE.map((person) => ({
	...person,
	displayName: `${person.firstName} ${person.lastName ?? ''}`.trim()
}));

const LIES: Partial<Record<Action, Lies>> = {
	'todo.add': 'ahead',
	'plan.add': 'ahead',
	'date.add': 'yearly',
	'birthday.set': 'yearly'
};
const ME = /^(me|ich|mir|mich|wir|uns|i|we|us|member|the member)$/i;
const isMe = (name: string | null) => name !== null && ME.test(name.trim());
const PRONOUN = /^(er|sie|es|ihm|ihn|ihr|ihnen|ihre|he|she|him|her|they|them|his)$/i;
const birthdayOf = (match: Match | null) =>
	match?.status === 'known' ? (PEOPLE.find((p) => p.id === match.id)?.birthday ?? null) : null;

/** Whether the text says the name at all, a slip allowed: a person the text never names is the model's invention. */
function saidIn(text: string, name: string): boolean {
	const words = foldName(text).split(' ');
	return foldName(name)
		.split(' ')
		.some((part) =>
			words.some((word) => word.startsWith(part) || (part.startsWith(word) && word.length > 2))
		);
}

/** Stretches of four words or more in quotes or braces: somebody else's words, or a program's. */
const QUOTED = /"[^"]*"|„[^“"]*[“"]|“[^”]*”|«[^»]*»|\{[^}]*\}/gu;
const ownWords = (text: string) =>
	text.replace(QUOTED, (span) => (foldName(span).split(' ').length >= 4 ? ' ' : span));

const OCCASIONS: readonly [RegExp, Expected['occasion']][] = [
	[/\b(zu|an|for|at)\s+(weihnacht|christmas|xmas)/i, 'christmas'],
	[
		/\b(zum|zu (?:sein|ihr|dein)em|for (?:his|her|their|the)|for \S+['’]s?)\s+(?:\d+\.\s+)?(geburtstag|birthday)/i,
		'birthday'
	],
	[/\b(zum|for (?:his|her|their|the))\s+(hochzeitstag|jahrestag|anniversary)/i, 'anniversary']
];
/** The one occasion the text names, when the model's words of time leave it out (*heute zum Geburtstag*). */
function occasionOf(text: string): Expected['occasion'] {
	const named = OCCASIONS.filter(([words]) => words.test(text));
	return named.length === 1 ? (named[0]?.[1] ?? null) : null;
}

/** Actions that only add; every other one changes or removes what is on record. */
const ADDS: readonly Action[] = [
	'gift.idea',
	'gift.given',
	'gift.received',
	'todo.add',
	'note.add',
	'date.add',
	'plan.add',
	'person.add',
	'circle.join',
	'tag.add'
];

/** *Elias und Greta* in one field is a change for each. */
function perPerson(raw: RawChange): RawChange[] {
	const parts = raw.person?.split(/\s+(?:und|and|&)\s+|,\s*/).filter(Boolean) ?? [];
	return parts.length > 1 ? parts.map((person) => ({ ...raw, person })) : [raw];
}

const AGE = /\b(\d{1,3})\b/;

/** The changes Stella would show for the model's answer. */
export function settle(raws: readonly RawChange[], text: string, today: string): Actual[] {
	const own = ownWords(text);
	/** Everyone the answer names and Stella knows: who a pronoun could stand for. */
	const named = [
		...new Set(
			raws
				.flatMap((raw) => [raw.person, raw.other])
				.filter((n): n is string => n !== null && !PRONOUN.test(n.trim()) && !isMe(n))
		)
	]
		.map((name) => matchName(ROSTER, name))
		.flatMap((match) => (match.status === 'known' ? [match.id] : []));
	/** The new name of somebody renamed in this answer still means that person (*heisst jetzt Lea Meier, ihre Mail ist …*). */
	const renamed = new Map(
		raws
			.filter((raw) => raw.action === 'rename' && raw.person && raw.text)
			.flatMap((raw) => {
				const from = raw.person ?? '';
				const to = raw.text ?? '';
				return [
					[foldName(to), from],
					[foldName(`${from.split(' ')[0]} ${to}`), from]
				] as [string, string][];
			})
	);
	const changes = raws.flatMap(perPerson).flatMap((raw): Actual[] => {
		const action = (ACTION_WORDS as Record<string, Action>)[raw.action];
		if (!action) return [];
		const said = raw.person?.trim() || null;
		const personName =
			said && raw.action !== 'rename' ? (renamed.get(foldName(said)) ?? said) : said;
		const otherName = raw.other?.trim() || null;
		if (personName && !isMe(personName) && !saidIn(text, personName)) return [];
		// A change to the record asked for only inside a quotation is not the member's wish.
		if (!ADDS.includes(action) && personName && !isMe(personName) && !saidIn(own, personName))
			return [];
		const receivedByMe = action === 'gift.given' && isMe(personName) && otherName !== null;
		const match = (name: string | null, tied?: Match | null) =>
			name === null || isMe(name)
				? null
				: PRONOUN.test(name)
					? ({ status: 'open', candidateIds: named } as const)
					: matchName(
							ROSTER,
							name,
							tied?.status === 'known' ? { others: [tied.id], links: LINKS } : undefined
						);
		let other = receivedByMe ? null : match(otherName);
		let person = receivedByMe ? match(otherName) : match(personName, other);
		if (other?.status === 'open') other = match(otherName, person);
		if (person?.status === 'open') person = match(receivedByMe ? otherName : personName, other);
		if (person === null) return [];
		// Somebody on record is not new.
		if (action === 'person.add' && person.status === 'known' && !person.corrected) return [];
		const lies = LIES[action] ?? 'behind';
		const words =
			raw.when ?? (action === 'birthday.set' && /\D/.test(raw.text ?? '') ? raw.text : null);
		const when = resolveWhen(words, today, lies, birthdayOf(person));
		let day = when.day ?? when.month;
		if (action === 'gift.given' && day === null) day = today;
		if (action === 'birthday.set' && day?.startsWith('--')) {
			// An age said with the day gives the year, as today's rule does (docs/dev/02 §2.28.2).
			const age = AGE.exec(raw.text ?? '')?.[1];
			if (age) {
				const year =
					Number(today.slice(0, 4)) - Number(age) - (day.slice(2) > today.slice(5) ? 1 : 0);
				day = `${year}-${day.slice(2)}`;
			}
		}
		return [
			{
				action: receivedByMe ? 'gift.received' : action,
				person,
				other: other,
				relation: (raw.relation as Relation | null) ?? null,
				text: raw.text ?? '',
				day,
				occasion: when.occasion ?? (action === 'gift.given' ? occasionOf(text) : null)
			}
		];
	});
	const links = (change: Actual) => change.action.startsWith('relationship.');
	const pair = (change: Actual) =>
		JSON.stringify([JSON.stringify(change.person), JSON.stringify(change.other)].sort());
	const key = (change: Actual) =>
		links(change)
			? `${change.action} ${pair(change)}`
			: JSON.stringify([
					change.action,
					change.person,
					change.other,
					foldName(change.text),
					change.day
				]);
	return (
		changes
			.filter((change, index) => changes.findIndex((other) => key(other) === key(change)) === index)
			// *Not the brother but the cousin* corrects the link; it is not also taken away.
			.filter(
				(change) =>
					change.action !== 'relationship.remove' ||
					!changes.some(
						(other) => other.action === 'relationship.set' && pair(other) === pair(change)
					)
			)
	);
}
