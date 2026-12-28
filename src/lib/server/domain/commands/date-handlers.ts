import { setBirthday, type BirthdayDeps } from '../contacts/birthday';
import { requireVisibleContact } from '../contacts/require-visible';
import { setBirthEstimate } from '../dates/birth-estimate';
import { otherBirthdayName } from '../dates/birthday-move';
import {
	addImportantDate,
	removeImportantDate,
	type ImportantDateDeps
} from '../dates/important-dates';
import { addSentBirthday } from '../dates/sent-birthday';
import type { CommandActor, CommandHandlers } from './dispatch';

// The commands for a person's dates and birthday: the birthday lives in the profile alone (ADR-152).

export interface DateContexts {
	importantDateDeps: ImportantDateDeps;
	birthdayDeps: BirthdayDeps;
}

type DateType = 'date.add' | 'date.remove' | 'contact.setBirthday' | 'contact.birthEstimate';

const viewerOf = ({ userId, householdId }: Pick<CommandActor, 'userId' | 'householdId'>) => ({
	id: userId,
	householdId
});

export function dateHandlers({
	importantDateDeps,
	birthdayDeps
}: DateContexts): Pick<CommandHandlers, DateType> {
	return {
		'date.add': async (actor, payload) => {
			// Kept for good: a device may hold a birthday added offline as `date.add` (ADR-152).
			if (payload.kind !== 'birthday') {
				await requireVisibleContact(importantDateDeps.contacts, actor, payload.contactId);
				return { dateId: await addImportantDate(importantDateDeps, payload) };
			}
			await addSentBirthday(
				{ ...importantDateDeps, ...birthdayDeps },
				viewerOf(actor),
				payload,
				otherBirthdayName(actor.locale)
			);
			return { dateId: null };
		},
		'date.remove': async (actor, { contactId, dateId }) => {
			await removeImportantDate(importantDateDeps, viewerOf(actor), { contactId, dateId });
			return { dateId };
		},
		'contact.setBirthday': (actor, payload) => setBirthday(birthdayDeps, viewerOf(actor), payload),
		'contact.birthEstimate': async (actor, payload) => {
			await setBirthEstimate(importantDateDeps, viewerOf(actor), payload);
			return { contactId: payload.contactId };
		}
	};
}
