import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import type { Viewer } from '../../access/visibility';

// Each member may point their account at the contact that is them, so the graph opens on their story; per member, not per household, as two people sharing a Stella are two contacts (docs/dev/02 §2.1.3).

/** Port: just enough of the contact store to prove the chosen record is one the member may see. */
export interface SelfContactLookup {
	findByIdVisibleTo(viewer: Viewer, id: string): Promise<{ id: string } | null>;
}

export interface SelfContactStore {
	/** Point the member at that contact, or clear the link with `null`. */
	updateSelfContact(userId: string, contactId: string | null): Promise<void>;
}

export interface SelfContactDeps {
	contacts: SelfContactLookup;
	accounts: SelfContactStore;
}

/** Thrown when the chosen contact does not exist, or is not one this member may see. */
export class UnknownSelfContactError extends TranslatableError {
	constructor(readonly contactId: string) {
		super(phrase('errors.self.notFound'), 'UnknownSelfContactError');
	}
}

/** Records which contact a member is, or clears the link when `contactId` is null or blank; an unseen contact is refused, as the link could not be undone in the UI and would leak a private record. */
export async function setSelfContact(
	deps: SelfContactDeps,
	viewer: Viewer,
	contactId: string | null
): Promise<string | null> {
	const wanted = contactId?.trim() ?? '';
	if (wanted === '') {
		await deps.accounts.updateSelfContact(viewer.id, null);
		return null;
	}

	const contact = await deps.contacts.findByIdVisibleTo(viewer, wanted);
	if (!contact) throw new UnknownSelfContactError(wanted);

	await deps.accounts.updateSelfContact(viewer.id, contact.id);
	return contact.id;
}
