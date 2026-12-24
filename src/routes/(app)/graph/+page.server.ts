import { requireUser, requireViewer } from '#lib/server/auth/guards.js';
import { canAddRelationshipTo } from '#lib/server/access/visibility.js';
import { getContact } from '#lib/server/domain/contacts/contacts.js';
import { chooseCenter, chosenPathTarget, wayBackTo } from './center';
import type { PageServerLoad } from './$types';

// The whole visible graph once as a slim, access-scoped snapshot; the browser does the rest without round trips (docs/dev/02 §2.7).
export const load: PageServerLoad = async ({ locals, url }) => {
	const user = requireUser(locals);
	const viewer = requireViewer(locals);

	const graph = await locals.services.relationships.graph.loadVisibleGraph(viewer);
	const center = chooseCenter(graph.nodes, url.searchParams.get('center'), user.selfContactId);

	// The way back to the profile or circle that linked here, named from the snapshot without a second query (docs/dev/05 §5.5).
	const cameFrom = wayBackTo(graph.nodes, center);

	// A profile holds only two hops, so it hands "how are we connected?" here (docs/dev/05 §5.5).
	const pathTo = chosenPathTarget(graph.nodes, url.searchParams.get('path'), center.id);

	// Missing-parent slots add a relationship (docs/dev/02 §2.7), so only for a viewer who may add one to the centre; a circle costs no read.
	const centrePerson = graph.nodes.some((n) => n.id === center.id && n.kind === 'person');
	const centreContact =
		centrePerson && center.id
			? await getContact(locals.services.people.contactDeps, viewer, center.id)
			: null;
	const mayAddRelationships = centreContact
		? canAddRelationshipTo(viewer, {
				householdId: centreContact.householdId,
				ownerId: centreContact.createdBy,
				visibility: centreContact.visibility
			})
		: false;

	const centreIsSelf = center.id !== null && center.id === user.selfContactId;

	return { graph, centerId: center.id, centreIsSelf, cameFrom, pathTo, mayAddRelationships };
};
