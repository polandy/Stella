import { phrase } from '../../../i18n/phrase';
import type { ContactNameReads } from '../contacts/contact-names';
import type { ContactLookup } from '../contacts/contacts';
import { requireVisibleContact } from '../contacts/require-visible';
import {
	InvalidInteractionError,
	logInteraction,
	type InteractionDeps,
	type LogInteractionInput
} from './interactions';

// The person and every named participant must be ones the author can see, an unknown id refused, so one kept on a phone (`interaction.log`, docs/dev/02 §2.18.1) is judged like one logged online (docs/dev/02 §2.6).

export interface LogCheckedDeps extends InteractionDeps {
	contacts: ContactLookup;
	/** Who a participant can be: the people the author sees and the household still browses. */
	contactNames: Pick<ContactNameReads, 'listBrowsableNamesAmong'>;
}

/** Log a touchpoint on a person the author can see, with participants they can see. */
export async function logInteractionChecked(
	deps: LogCheckedDeps,
	author: { userId: string; householdId: string },
	input: Required<Omit<LogInteractionInput, 'visibility'>> & Pick<LogInteractionInput, 'visibility'>
): Promise<{ interactionId: string }> {
	await requireVisibleContact(deps.contacts, author, input.contactId);
	const viewer = { id: author.userId, householdId: author.householdId };
	// Only the people named are looked up, in the same browsing scope the picker offers.
	const named = [...new Set(input.participantIds)];
	const found =
		named.length === 0 ? [] : await deps.contactNames.listBrowsableNamesAmong(viewer, named);
	if (found.length !== named.length) {
		throw new InvalidInteractionError(phrase('errors.interaction.participantNotFound'));
	}
	const interactionId = await logInteraction(
		deps,
		{ ...author, defaultVisibility: input.visibility ?? 'shared' },
		input
	);
	return { interactionId };
}
