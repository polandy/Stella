import { GENDERS, isGender } from '../people/gender';
import type { PersonChange, Picks } from './person-change';
import type { RecordedPerson } from './person-facts';

// A person's description and gender set by a sentence (docs/dev/02 §2.28.16).

const NOTHING_ELSE = { command: null, blocked: null, livesWith: [] };

/** The description, replaced as a whole. */
export function descriptionChange(
	text: string,
	{ description }: RecordedPerson,
	picks: Picks
): PersonChange {
	const typed = picks.text('description') ?? text;
	const after = typed.trim();
	const change: PersonChange = {
		...NOTHING_ELSE,
		action: 'description.set',
		fields: [{ name: 'description', before: description, after: typed, edit: 'text' }],
		expect: description
	};
	if (!after) return { ...change, blocked: 'empty' };
	if (after === description?.trim()) return { ...change, blocked: 'onRecord' };
	return {
		...change,
		command: {
			type: 'contact.describe',
			payload: { contactId: picks.contactId, description: after }
		}
	};
}

/** `said` is the gender the text names, one of the three. */
export function genderChange(said: string, { gender }: RecordedPerson, picks: Picks): PersonChange {
	const after = picks.choice('gender') ?? said;
	const change: PersonChange = {
		...NOTHING_ELSE,
		action: 'gender.set',
		fields: [
			{
				name: 'gender',
				before: gender,
				after,
				edit: GENDERS.map((value) => ({ value, label: null }))
			}
		],
		expect: gender
	};
	if (after === gender) return { ...change, blocked: 'onRecord' };
	if (!isGender(after)) return { ...change, blocked: 'choose' };
	return {
		...change,
		command: {
			type: 'contact.setGender',
			payload: { contactId: picks.contactId, gender: after }
		}
	};
}
