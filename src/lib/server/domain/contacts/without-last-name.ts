import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import { clearsNoLastName } from '../../../surnames/review';
import type { NameRepository } from './name-parts';

// *No last name* is kept on the person, so it is one answer for every member and travels with them in the archive (docs/dev/02 §2.2.4.2).

/** The port the mark is written through (docs/dev/08 §8.3). */
export interface WithoutLastNameRepository extends Pick<NameRepository, 'findByIdVisibleTo'> {
	/** Set the mark to `at`, or clear it with null; false when the viewer does not see them. */
	markWithoutLastName(viewer: Viewer, id: string, at: number | null): Promise<boolean>;
}

export interface WithoutLastNameDeps {
	withoutLastName: WithoutLastNameRepository;
	clock: Clock;
}

/** Settles a person as having no last name; someone given one since the list was drawn is left alone. False when not visible. */
export async function settleWithoutLastName(
	deps: WithoutLastNameDeps,
	viewer: Viewer,
	contactId: string
): Promise<boolean> {
	const person = await deps.withoutLastName.findByIdVisibleTo(viewer, contactId);
	if (person === null) return false;
	if (clearsNoLastName(person.lastName)) return true;
	return deps.withoutLastName.markWithoutLastName(viewer, contactId, deps.clock.now());
}

/** *Ask again*: the person is back on the list. False when the person is not visible. */
export async function askAgainForLastName(
	deps: WithoutLastNameDeps,
	viewer: Viewer,
	contactId: string
): Promise<boolean> {
	if ((await deps.withoutLastName.findByIdVisibleTo(viewer, contactId)) === null) return false;
	return deps.withoutLastName.markWithoutLastName(viewer, contactId, null);
}
