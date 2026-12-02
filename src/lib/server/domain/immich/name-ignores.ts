import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import { isImmichId } from './gateway';
import { ImmichLinkRefusedError } from './links';

// No contact to hang it on, so an ignored face is the household's; kept with who and when, and not in the activity log, like an ignored pair.

export interface ImmichNameIgnore {
	householdId: string;
	immichPersonId: string;
	/** The member who ignored it. */
	ignoredBy: string;
	ignoredAt: number;
}

/** Where ignored faces are kept, per household. */
export interface ImmichNameIgnoreRepository {
	/** The viewer's household's ignored faces, oldest first. */
	listForHousehold(viewer: Viewer): Promise<ImmichNameIgnore[]>;
	/** Keeps the face; one already kept keeps its first record (who, when). */
	save(ignore: ImmichNameIgnore): Promise<void>;
	/** Forgets the face for the viewer's household; false when nothing was removed. */
	remove(viewer: Viewer, immichPersonId: string): Promise<boolean>;
}

export interface ImmichNameIgnoreDeps {
	nameIgnores: ImmichNameIgnoreRepository;
	clock: Clock;
}

type Actor = { userId: string; householdId: string };

/** *Ignore* on a row of *New from Immich*. Needs nothing from Immich. */
export async function ignoreNewcomer(
	deps: ImmichNameIgnoreDeps,
	actor: Actor,
	immichPersonId: string
): Promise<void> {
	if (!isImmichId(immichPersonId)) throw new ImmichLinkRefusedError('notFound');
	await deps.nameIgnores.save({
		householdId: actor.householdId,
		immichPersonId,
		ignoredBy: actor.userId,
		ignoredAt: deps.clock.now()
	});
}

/** *Propose again*: forget that the face was ignored. */
export function proposeNewcomerAgain(
	deps: Pick<ImmichNameIgnoreDeps, 'nameIgnores'>,
	viewer: Viewer,
	immichPersonId: string
): Promise<boolean> {
	return deps.nameIgnores.remove(viewer, immichPersonId);
}
