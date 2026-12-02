import { json } from '@sveltejs/kit';
import { readPeopleStamp } from '#lib/server/shell-people.js';
import type { RequestHandler } from './$types';

// A few aggregates, not the list, so a kept shell can tell whether its people are current (docs/dev/04 §4.9); cookie-signed, not the scripting API.
export const GET: RequestHandler = async ({ locals }) => {
	const user = locals.user;
	if (!user) return json({ error: { code: 'unauthorized' } }, { status: 401 });
	const peopleStamp = await readPeopleStamp(locals.services.people, user);
	// An answer about right now; a kept copy would say a stale list is current.
	return json({ stamp: peopleStamp }, { headers: { 'Cache-Control': 'no-store' } });
};
