import { foldForSearch } from '../../search/fold';
import type { GraphModel } from './types';

// Suggests people from the snapshot the explorer route holds, so typing asks nothing of the server.

/** A person the find field can suggest. */
export interface FindablePerson {
	id: string;
	displayName: string;
}

/** The most suggestions shown under the field at once. */
export const SUGGESTION_LIMIT = 6;

/** The people in `graph` (circles are reached through them), by name. */
export function peopleOf(graph: GraphModel): FindablePerson[] {
	return graph.nodes
		.filter((n) => n.kind === 'person')
		.map((n) => ({ id: n.id, displayName: n.label }))
		.sort((a, b) => a.displayName.localeCompare(b.displayName));
}

/** Those whose name holds what was typed, whatever its case and accents; nobody for an empty field. */
export function matchPeople(people: readonly FindablePerson[], query: string): FindablePerson[] {
	const wanted = foldForSearch(query.trim());
	return wanted
		? people.filter((c) => foldForSearch(c.displayName).includes(wanted)).slice(0, SUGGESTION_LIMIT)
		: [];
}
