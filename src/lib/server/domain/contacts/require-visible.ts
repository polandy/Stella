import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import type { ContactLookup } from './contacts';

// A command kept on a phone may arrive after its person was deleted, merged or made private, so every addition checks again (docs/dev/02 §2.18.2).

/** The person something is being added to is not one the author can see (any more). */
export class ContactGoneError extends TranslatableError {
	constructor() {
		super(phrase('errors.contact.notFound'), 'ContactGoneError');
	}
}

/** Resolve when `contactId` is visible to the author; refuse with `ContactGoneError` otherwise. */
export async function requireVisibleContact(
	contacts: ContactLookup,
	author: { userId: string; householdId: string },
	contactId: string
): Promise<void> {
	const viewer = { id: author.userId, householdId: author.householdId };
	if (!(await contacts.findByIdVisibleTo(viewer, contactId))) throw new ContactGoneError();
}

/** `apply`, run only when the payload's person is visible; for older use-cases that took the check on trust from their caller. */
export function onVisibleContact<P extends { contactId: string }, R>(
	contacts: ContactLookup,
	apply: (author: { userId: string; householdId: string }, payload: P) => Promise<R>
): (author: { userId: string; householdId: string }, payload: P) => Promise<R> {
	return async (author, payload) => {
		await requireVisibleContact(contacts, author, payload.contactId);
		return apply(author, payload);
	};
}
