import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import { ContactGoneError } from '../contacts/require-visible';
import { isImmichId } from './gateway';
import { ImmichLinkRefusedError, type LinkVisibleContacts } from './links';

// An ignore is about the pair, household data seen with the contact, never the face or person alone; it keeps who and when so proposals never silently vanish.

export interface ImmichIgnore {
	contactId: string;
	immichPersonId: string;
	/** The member who ignored it. */
	ignoredBy: string;
	ignoredAt: number;
}

/** Where ignored pairs are kept. Reads and removals are scoped to what the viewer may see. */
export interface ImmichIgnoreRepository {
	/** The ignored pairs whose contact the viewer sees. */
	listVisibleTo(viewer: Viewer): Promise<ImmichIgnore[]>;
	/** Keeps the pairs; one already kept keeps its first record (who, when). */
	save(ignores: readonly ImmichIgnore[]): Promise<void>;
	/** Removes one pair, only when the viewer sees its contact; false when nothing was removed. */
	remove(viewer: Viewer, contactId: string, immichPersonId: string): Promise<boolean>;
}

export interface ImmichIgnoreDeps {
	ignores: ImmichIgnoreRepository;
	contacts: LinkVisibleContacts;
	clock: Clock;
}

/** More faces than any one row of the list shows; a post with more is not from the list. */
const MAX_FACES_PER_ROW = 50;

type Actor = { userId: string; householdId: string };

/** Ignores the contact with each face the row showed, and nothing beyond them. */
export async function ignoreMatch(
	deps: ImmichIgnoreDeps,
	actor: Actor,
	contactId: string,
	immichPersonIds: readonly string[]
): Promise<void> {
	const viewer: Viewer = { id: actor.userId, householdId: actor.householdId };
	if (!(await deps.contacts.findByIdVisibleTo(viewer, contactId))) throw new ContactGoneError();
	if (
		immichPersonIds.length === 0 ||
		immichPersonIds.length > MAX_FACES_PER_ROW ||
		!immichPersonIds.every(isImmichId)
	)
		throw new ImmichLinkRefusedError('notFound');

	const ignoredAt = deps.clock.now();
	await deps.ignores.save(
		[...new Set(immichPersonIds)].map((immichPersonId) => ({
			contactId,
			immichPersonId,
			ignoredBy: actor.userId,
			ignoredAt
		}))
	);
}

/** *Propose again*: forget that the pair was ignored. Needs nothing from Immich. */
export function proposeAgain(
	deps: Pick<ImmichIgnoreDeps, 'ignores'>,
	viewer: Viewer,
	contactId: string,
	immichPersonId: string
): Promise<boolean> {
	return deps.ignores.remove(viewer, contactId, immichPersonId);
}
