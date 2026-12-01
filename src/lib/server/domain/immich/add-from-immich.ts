import type { Viewer } from '../../access/visibility';
import type { CreateContactInput } from '../contacts/contacts';
import type { PersonAdder } from '../contacts/add-person';
import { isImmichId } from './gateway';
import { ImmichLinkRefusedError, linkToImmich, type ImmichLinkDeps } from './links';

// *Assign…* on *New from Immich*: both paths end in `linkToImmich`, so every check of the picker holds (ADR-096).

export interface AddFromImmichDeps extends ImmichLinkDeps {
	/** Adds a person the way every person added by hand is added (`createContact`). */
	addContact(adder: PersonAdder, input: CreateContactInput): Promise<string>;
}

/** The name the create form posts; blank parts read as missing. */
export interface NewcomerName {
	firstName: string;
	lastName: string;
	nickname: string;
	/** Asked for when there is no last name, so they can be told apart (docs/dev/02 §2.2.3). */
	description: string;
}

/** Linking would take someone's other face away, so the screen asks first and posts again with `replace`. */
export class WouldReplaceLinkError extends ImmichLinkRefusedError {
	constructor(displayName: string) {
		super({ alreadyLinked: displayName });
		this.name = 'WouldReplaceLinkError';
	}
}

const viewerOf = (actor: { userId: string; householdId: string }): Viewer => ({
	id: actor.userId,
	householdId: actor.householdId
});

/** The face is checked before anyone is added; only a race with another member leaves the person added and unlinked. */
export async function addPersonFromImmich(
	deps: AddFromImmichDeps,
	adder: PersonAdder,
	immichPersonId: string,
	name: NewcomerName
): Promise<string> {
	if (!isImmichId(immichPersonId)) throw new ImmichLinkRefusedError('notFound');
	const holder = (await deps.links.holdersOf(viewerOf(adder), [immichPersonId])).get(
		immichPersonId
	);
	if (holder) throw new ImmichLinkRefusedError({ linkedTo: holder });
	const person = await deps.gateway.person(immichPersonId);
	if (!person.ok) throw new ImmichLinkRefusedError(person.failure);
	if (person.value.hidden) throw new ImmichLinkRefusedError('notFound');

	const contactId = await deps.addContact(adder, { ...name, visibility: 'shared' });
	await linkToImmich(deps, adder, contactId, immichPersonId);
	return contactId;
}

/** *This is the person*; someone linked to another face would lose it, so that takes `replace`. */
export async function assignNewcomer(
	deps: ImmichLinkDeps,
	actor: { userId: string; householdId: string },
	contactId: string,
	immichPersonId: string,
	{ replace }: { replace: boolean }
): Promise<void> {
	const current = await deps.links.findForContactVisibleTo(viewerOf(actor), contactId);
	if (current && current.immichPersonId !== immichPersonId && !replace) {
		const contact = await deps.contacts.findByIdVisibleTo(viewerOf(actor), contactId);
		throw new WouldReplaceLinkError(contact?.displayName ?? '');
	}
	await linkToImmich(deps, actor, contactId, immichPersonId);
}
