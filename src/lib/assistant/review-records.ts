import { contactChange, contactRemovalChange } from './contact-change';
import type { PersonChoice } from './people';
import { deathChange, nameChange, type PersonChange, type Picks } from './person-change';
import {
	DECEASED,
	JOB_PARTS,
	NAME_PARTS,
	NOBODY,
	type RecordedField,
	type RecordedPerson
} from './person-facts';
import type { Proposal } from './proposals';
import type { Review } from './review';

// A change to the person against their record, as it was read or as a save found it (docs/dev/02 §2.28.11).

/** Where the review keeps what the member says of one field of a row. */
export const fieldKey = (key: string, field: string) => `${key}.${field}`;

export function changeOf(
	review: Review,
	{ key, kind, text, day, said = '', contact, removal, dated }: Proposal,
	person: PersonChoice
): PersonChange | null {
	const id = person.status === 'known' ? person.id : '';
	const record = review.sorted.records?.[id] ?? NOBODY;
	const picks: Picks = {
		contactId: id,
		text: (name) => review.edits[fieldKey(key, name)],
		choice: (name) => review.choices[fieldKey(key, name)],
		day: review.days[key]
	};
	if (kind === 'name') return nameChange(text, said, record, picks);
	if (kind === 'death') return deathChange(day, dated?.today ?? '', record, picks);
	if (contact) return contactChange(contact, text, said, record, picks);
	return removal ? contactRemovalChange(removal, record, picks) : null;
}

/** The person's record with what a save found in it for this change. */
export function recordNow(
	person: RecordedPerson,
	key: string,
	{ command }: PersonChange,
	current: string | null
): RecordedPerson {
	const parts = current?.split('\n') ?? [];
	const partsOf = <P extends string>(names: readonly P[], sent: object) =>
		Object.fromEntries(
			names.filter((name) => name in sent).map((name, i) => [name, parts[i] || null])
		);
	switch (command?.type) {
		case 'contact.editName':
			return { ...person, ...partsOf(NAME_PARTS, command.payload) };
		case 'contact.setJob':
			return { ...person, ...partsOf(JOB_PARTS, command.payload) };
		case 'contact.setDeath':
			return {
				...person,
				deceased: current !== null,
				deathDay: current === DECEASED ? null : current
			};
		case 'field.add': {
			if (current === null) return person;
			const { kind, label } = command.payload;
			const found: RecordedField = {
				...{ id: `found:${key}`, kind, label: label ?? null, value: current },
				unnamed: true
			};
			return { ...person, fields: [...person.fields, found] };
		}
		case 'field.edit':
		case 'field.remove':
			return { ...person, fields: valueNow(person.fields, command.payload.fieldId, current) };
		case 'home.changeLine':
			return { ...person, homes: valueNow(person.homes, command.payload.homeId, current) };
		default:
			return person;
	}
}

const valueNow = <T extends { id: string; value: string }>(
	all: readonly T[],
	id: string,
	value: string | null
): T[] => all.flatMap((one) => (one.id !== id ? [one] : value === null ? [] : [{ ...one, value }]));
