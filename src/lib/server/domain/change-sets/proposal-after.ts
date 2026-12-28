import { ARCHIVED, joinedValues } from '../../../assistant/person-facts';
import type { JsonCommand } from '../../../commands/commands';
import { readCommand } from '../../commands/parse';

// What a proposed command would leave on record (docs/dev/02 §2.28.10), to tell a change from one already there.

/** The envelope a command is read with before it is sent; the sent one gets its own id. */
export const CHECK_ID = '00000000000000000000000000';

/** What the command sets, as `currentValue` would read it once written; null for a change it cannot tell. */
export function afterOf(command: Omit<JsonCommand, 'id' | 'issuedAt'>): string | null {
	const read = readCommand({ ...command, id: CHECK_ID, issuedAt: 0 });
	if (!read.ok) return null;
	const { command: one } = read;
	switch (one.type) {
		case 'field.add':
			return one.payload.kind === 'school' ? one.payload.value : null;
		case 'date.add':
			return one.payload.kind === 'birthday' ? one.payload.date : null;
		case 'contact.setBirthday':
			return one.payload.date ?? null;
		case 'contact.birthEstimate':
			return one.payload.year;
		case 'contact.archive':
			return ARCHIVED;
		case 'journal.edit':
			return one.payload.body;
		case 'note.edit':
			return joinedValues([one.payload.body, one.payload.title]);
		case 'circle.rename':
			return one.payload.name;
		case 'circle.setRole':
			return one.payload.role;
		case 'contact.describe':
			return one.payload.description;
		case 'contact.setGender':
			return one.payload.gender;
		default:
			return null;
	}
}
