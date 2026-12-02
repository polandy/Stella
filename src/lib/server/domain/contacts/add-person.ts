import type { Locale } from '../../../i18n/locales';
import type { ContactAddPayload } from '../../../commands/commands';
import { setSelfContact, type SelfContactStore } from '../household/self-contact';
import { createContact } from './create-contact';
import type { ContactDeps } from './contacts';

// The `contact.add` use-case; adding yourself claims the record in the same step, so a queued offline add ends the same (docs/dev/02 §2.2).

export interface AddPersonDeps extends ContactDeps {
	accounts: SelfContactStore;
}

export interface PersonAdder {
	userId: string;
	householdId: string;
	/** Their language: a nickname in the shown name takes its quote marks (docs/dev/02 §2.2). */
	locale: Locale;
}

export async function addPerson(
	deps: AddPersonDeps,
	adder: PersonAdder,
	payload: ContactAddPayload
): Promise<{ contactId: string }> {
	const { isSelf, ...person } = payload;
	const contactId = await createContact(
		deps,
		{ ...adder, defaultVisibility: person.visibility },
		person
	);
	if (isSelf) {
		// Through the Settings picker's use-case, so a member can only be a record they can see.
		await setSelfContact(deps, { id: adder.userId, householdId: adder.householdId }, contactId);
	}
	return { contactId };
}
