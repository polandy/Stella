import { foldName } from '../immich/match';
import { genderSaid, gendersIn } from './gender-said';
import { contactRemovalOf, contactValueOf } from './contact-values';
import type { PersonChoice } from './people';
import type { PersonChangeKind, PersonRecordKind, Proposal, SettledChange } from './proposals';

// A change to the person as a proposal: the words as said, weighed only on its row (docs/dev/02 §2.28.11).

/** A full stop after a digit is a date's or an ordinal's, not a sentence's end. */
export const SENTENCE_END = /(?<=[!?;])\s+|(?<=(?<!\d)\.)\s+|\n+/;

export const isIn = (sentence: string, name: string) =>
	name !== '' && ` ${foldName(sentence)} `.includes(` ${foldName(name)} `);

/** The member's own sentence that says the value, else the person; else the whole text. */
export function sentenceOf(own: string, value: string, person: string): string {
	const sentences = own.split(SENTENCE_END);
	return (
		sentences.find((one) => value !== '' && one.includes(value)) ??
		sentences.find((one) => isIn(one, person)) ??
		own
	);
}

/** Whom a choice stands for, to tell two apart by. */
export const whoIs = (choice: PersonChoice | null) =>
	choice && (choice.status === 'known' ? choice.id : `? ${foldName(choice.said)}`);

/** What only an item has, left empty on a change to the person or a link. */
export const NO_ITEM = {
	month: null,
	when: null,
	dateKind: null,
	given: false,
	occasion: null,
	age: null,
	birthYear: null,
	giver: null,
	previous: null
} as const;

type PersonChangeRow = Pick<Proposal, 'text' | 'day' | 'said' | 'contact' | 'removal' | 'dated'> & {
	kind: PersonChangeKind;
};

/** A change to the person as it was said; null without the value it needs. */
function personChangeOf(
	kind: PersonChangeKind,
	{ text, day, said }: SettledChange,
	today: string
): PersonChangeRow | null {
	const base = { kind, text: text.trim(), day: null, said, dated: null };
	switch (kind) {
		case 'name':
		case 'describe':
			return base.text ? base : null;
		case 'gender': {
			const gender = genderSaid(base.text, said);
			return gender && { ...base, text: gender };
		}
		case 'contact': {
			const contact = contactValueOf(text, said);
			return contact && { ...base, contact };
		}
		case 'contactRemove':
			return { ...base, removal: contactRemovalOf(text, said) };
		case 'death':
			return { ...base, text: '', day, dated: { years: [], today } };
	}
}

/** *Pflegerin* and *beim Inselspital* read as two changes are one job: joined into the row that lacks the part. */
function joinedJob(rows: readonly Proposal[], person: PersonChoice, row: PersonChangeRow): boolean {
	const added = row.contact;
	if (added?.kind !== 'job') return false;
	const part = added.jobTitle === null ? 'company' : 'jobTitle';
	const other = rows.find(
		({ contact, person: whose }) =>
			contact?.kind === 'job' && contact[part] === null && whoIs(whose) === whoIs(person)
	);
	if (!other?.contact || (added.jobTitle !== null && added.company !== null)) return false;
	other.contact = { ...other.contact, [part]: added[part] };
	other.text = `${other.text}, ${row.text}`;
	return true;
}

/** Adds the change to `rows`, or to the job already among them; false when it lacks the value it needs. */
export function addPersonChange(
	rows: Proposal[],
	kind: PersonChangeKind,
	change: SettledChange,
	today: string
): boolean {
	const { person } = change;
	// Read into a name or a pronoun, so dropped without a word.
	if (kind === 'gender' && gendersIn(change.said).length === 0) return true;
	const row = personChangeOf(kind, change, today);
	if (!row) return false;
	if (!joinedJob(rows, person, row))
		rows.push({ ...NO_ITEM, ...row, key: String(rows.length), person });
	return true;
}

/** Adds the change to a person's whole record; false for a merge that names nobody to merge with. */
export function addPersonRecord(
	rows: Proposal[],
	kind: PersonRecordKind,
	{ person, other, said }: SettledChange
): boolean {
	if (kind === 'personMerge' && !other) return false;
	const with_ = kind === 'personMerge' && other ? { other } : {};
	const words = { kind, text: '', day: null, said, dated: null } as const;
	rows.push({ ...NO_ITEM, ...words, ...with_, key: String(rows.length), person });
	return true;
}
