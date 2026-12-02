import { json } from '@sveltejs/kit';
import type { VisiblePerson } from '#lib/pwa/people-ahead.js';
import { listContacts } from '#lib/server/domain/contacts/directory.js';
import type { RequestHandler } from './$types';

// Who the member can see now, so the service worker keeps and drops pages (docs/dev/02 §2.18, ADR-114); cookie-signed, not the scripting API.
export const GET: RequestHandler = async ({ locals }) => {
	const user = locals.user;
	if (!user) return json({ error: { code: 'unauthorized' } }, { status: 401 });

	const viewer = { id: user.id, householdId: user.householdId };
	const people: VisiblePerson[] = (
		await listContacts(locals.services.people.contactDirectoryDeps, viewer)
	).map(({ id, avatarPhotoId }) => ({
		id,
		avatarPhotoId
	}));
	// An answer about right now: a copy of it would keep a person on the device, or drop one.
	return json({ people }, { headers: { 'Cache-Control': 'no-store' } });
};
