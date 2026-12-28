import { asSetBirthday, setBirthday, type BirthdayDeps } from '../contacts/birthday';
import { onVisibleContact } from '../contacts/require-visible';
import { setBirthEstimate } from '../dates/birth-estimate';
import {
	addImportantDate,
	removeImportantDate,
	type ImportantDateDeps
} from '../dates/important-dates';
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
		'date.add': onVisibleContact(importantDateDeps.contacts, async (actor, payload) => {
			// Kept for good: a device may hold a birthday added offline as `date.add` (ADR-152).
			const birthday = asSetBirthday(payload);
			if (!birthday) return { dateId: await addImportantDate(importantDateDeps, payload) };
			await setBirthday(birthdayDeps, viewerOf(actor), birthday);
			return { dateId: null };
		}),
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
