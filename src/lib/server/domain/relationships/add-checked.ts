import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import { decodeRelationshipChoice, endpointsForSide } from '../../../relationships/type-options';
import type { ContactLookup } from '../contacts/contacts';
import { requireVisibleContact } from '../contacts/require-visible';
import { createRelationship, type CreateRelationshipDeps } from './relationships';

// One use-case so a link kept on a phone is refused for the same reasons (both people visible, type and side known, then every guardrail), each a sentence, never an error retried for ever (docs/dev/02 §2.18.1).

/** The type named is not one Stella knows (any more) — a custom type deleted meanwhile, say. */
export class UnknownRelationshipTypeError extends TranslatableError {
	constructor() {
		super(phrase('errors.relationship.needPersonAndType'), 'UnknownRelationshipTypeError');
	}
}

export interface AddCheckedDeps extends CreateRelationshipDeps {
	contacts: ContactLookup;
}

export interface AddRelationshipInput {
	/** Whose page it was entered on. */
	contactId: string;
	targetId: string;
	/** Type *and* side, as `encodeRelationshipChoice` wrote them. */
	typeChoice: string;
	description: string | null;
	sinceDate: string | null;
	untilDate: string | null;
	status: string | null;
	parentKind: string | null;
}

/** Store a link between two people the author can see; returns its id. */
export async function addRelationshipChecked(
	deps: AddCheckedDeps,
	author: { userId: string; householdId: string },
	input: AddRelationshipInput
): Promise<{ relationshipId: string }> {
	const choice = decodeRelationshipChoice(input.typeChoice);
	if (!choice) throw new UnknownRelationshipTypeError();
	await requireVisibleContact(deps.contacts, author, input.contactId);
	await requireVisibleContact(deps.contacts, author, input.targetId);

	const viewer = { id: author.userId, householdId: author.householdId };
	if (!(await deps.types.getType(viewer, choice.typeId))) throw new UnknownRelationshipTypeError();

	const relationshipId = await createRelationship(deps, viewer, {
		...endpointsForSide(input.contactId, input.targetId, choice.side),
		typeId: choice.typeId,
		// A refusal describes the blocking link from the page it was entered on.
		perspectiveContactId: input.contactId,
		description: input.description,
		sinceDate: input.sinceDate,
		untilDate: input.untilDate,
		status: input.status,
		parentKind: input.parentKind
	});
	return { relationshipId };
}
