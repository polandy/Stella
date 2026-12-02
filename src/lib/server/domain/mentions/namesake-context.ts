import type { Viewer } from '../../access/visibility';
import { todayFor } from '../../../dates/today';
import type { Clock } from '../../clock';
import { contextOfPeople, type PersonContextDeps } from '../contacts/person-context';
import { AmbiguousMentionError } from './resolve-for-audience';

// A refused `@Thomas` names each Thomas as the pickers do, by a relationship or circle the author may see (docs/dev/02 §2.2.3), read only once a text is refused so a plain text costs no extra query.

export interface NamesakeContextDeps extends PersonContextDeps {
	/** The contact a member is, so a link to them reads *Your sibling*; null while unsaid. */
	selfContactOf(userId: string): Promise<string | null>;
	clock: Clock;
}

/** Runs `write`; when it refuses a handle several people answer to, refuses again with what `viewer` may see of their relationships and circles; anything else passes through. */
export async function withNamesakeContext<T>(
	deps: NamesakeContextDeps,
	viewer: Viewer,
	write: () => Promise<T>
): Promise<T> {
	try {
		return await write();
	} catch (err) {
		if (!(err instanceof AmbiguousMentionError)) throw err;
		const contexts = await contextOfPeople(deps, viewer, {
			people: err.people,
			selfContactId: await deps.selfContactOf(viewer.id),
			// The server's day, as the pickers' lines use (`(app)/+layout.server.ts`).
			today: todayFor(deps.clock)
		});
		throw err.withContext(new Map(Object.entries(contexts)));
	}
}
