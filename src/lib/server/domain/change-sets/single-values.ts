import type { Command } from '../../../commands/commands';
import { JOB_PARTS, NAME_PARTS } from '../../../assistant/person-facts';
import { SINGLE_FIELD_KINDS, type ContactFieldKind } from '../../../people/contact-fields';

// Which single values a command replaces (docs/dev/02 §2.28.5): a set takes each of them once.

/** One value a command replaces. */
export interface SingleValue {
	key: string;
	/** The one resident whose line of a shared home changes; null for the value as a whole. */
	by: string | null;
}

const whole = (...key: string[]): SingleValue => ({ key: key.join(':'), by: null });

/** What `command` replaces, `fieldKind` being that of the field it names; none for an addition, which lands beside what is there. */
export function singleValuesOf(command: Command, fieldKind?: ContactFieldKind): SingleValue[] {
	switch (command.type) {
		case 'date.add': {
			const { kind, contactId, date } = command.payload;
			if (kind !== 'birthday') return [];
			const birthday = whole('birthday', contactId);
			// A full birthday also clears the estimated birth year.
			return date.trim().startsWith('--') ? [birthday] : [birthday, whole('birthYear', contactId)];
		}
		case 'contact.setBirthday': {
			const { contactId, date } = command.payload;
			const birthday = whole('birthday', contactId);
			if (date === undefined) return [birthday];
			// A full birthday, and a removal, also clear the estimated birth year.
			return date?.trim().startsWith('--') ? [birthday] : [birthday, whole('birthYear', contactId)];
		}
		case 'contact.birthEstimate':
			return [whole('birthYear', command.payload.contactId)];
		case 'field.add': {
			const { kind, contactId } = command.payload;
			return SINGLE_FIELD_KINDS.includes(kind) ? [whole(kind, contactId)] : [];
		}
		case 'contact.editName': {
			const { payload } = command;
			// Keeping the last name as former name replaces that one too.
			const named = NAME_PARTS.filter(
				(part) =>
					payload[part] !== undefined ||
					(part === 'formerName' && payload.keepFormerName && payload.lastName !== undefined)
			);
			return named.map((part) => whole(part, payload.contactId));
		}
		case 'contact.setJob': {
			const { payload } = command;
			const named = JOB_PARTS.filter((part) => payload[part] !== undefined);
			return named.map((part) => whole(part, payload.contactId));
		}
		case 'contact.setDeath':
			return [whole('death', command.payload.contactId)];
		case 'contact.archive':
		case 'contact.restore':
			return [whole('archived', command.payload.contactId)];
		case 'field.edit':
		case 'field.remove': {
			const { contactId, fieldId } = command.payload;
			const field = whole('field', fieldId);
			// A school is also replaced by adding one, so it is that value as well.
			return fieldKind && SINGLE_FIELD_KINDS.includes(fieldKind)
				? [field, whole(fieldKind, contactId)]
				: [field];
		}
		case 'home.changeLine': {
			const { homeId, contactId, scope } = command.payload;
			return [{ key: `home:${homeId}`, by: scope === 'only' ? contactId : null }];
		}
		case 'relationship.edit':
		case 'relationship.remove':
			return [whole('link', command.payload.relationshipId)];
		case 'circle.leave':
			return [whole('circle', command.payload.circleId, command.payload.contactId)];
		case 'tag.remove':
			return [whole('tag', command.payload.tagId, command.payload.contactId)];
		case 'gift.markBought':
		case 'gift.markGiven':
		case 'gift.remove':
		case 'gift.assign':
		case 'gift.edit':
			return [whole('gift', command.payload.giftId)];
		case 'todo.tick':
		case 'todo.remove':
		case 'todo.edit':
			return [whole('todo', command.payload.todoId)];
		case 'plan.done':
		case 'plan.remove':
		case 'plan.edit':
			return [whole('plan', command.payload.planId)];
		// Booking goes beside a new day for the same outing.
		case 'plan.book':
			return [whole('planBook', command.payload.planId)];
		case 'stock.assign': {
			const { stockItemId, contactIds } = command.payload;
			return contactIds.map((contactId) => whole('stock', stockItemId, contactId));
		}
		case 'note.remove':
		case 'note.edit':
			return [whole('note', command.payload.noteId)];
		case 'journal.edit':
		case 'journal.remove':
			return [whole('moment', command.payload.entryId)];
		case 'contact.describe':
			return [whole('description', command.payload.contactId)];
		case 'contact.setGender':
			return [whole('gender', command.payload.contactId)];
		case 'circle.rename':
			return [whole('circleName', command.payload.circleId)];
		// Leaving replaces the role with the membership, so both take the one value.
		case 'circle.setRole':
			return [whole('circle', command.payload.circleId, command.payload.contactId)];
		case 'date.remove':
			return [whole('date', command.payload.dateId)];
		default:
			return [];
	}
}

/** Whether two replaced values are one: two residents changing only their own line are not. */
export const isSameValue = (a: SingleValue, b: SingleValue): boolean =>
	a.key === b.key && (a.by === null || b.by === null || a.by === b.by);
