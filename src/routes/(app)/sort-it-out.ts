import { error, type RequestEvent } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { systemClock } from '#lib/server/clock.js';
import { sortItOut } from '#lib/server/domain/assistant/sort-it-out.js';
import { todayFor } from '#lib/dates/today.js';
import { assistantFailure } from './assistant-failure';

/*
 * Home's *Sort it out* (docs/dev/02 §2.28): the composer's text in, proposals out. It writes
 * nothing — what the member ticks is saved through the ordinary commands — so it is a form
 * action only for the session and the CSRF rules every action has.
 */
export async function sortItOutAction({ request, locals }: RequestEvent) {
	const viewer = requireViewer(locals);
	const assistant = locals.services.assistant;
	if (!assistant) error(404, 'Not Found');
	const form = await request.formData();
	try {
		const sorted = await sortItOut(assistant.sortItOutDeps, viewer, {
			text: String(form.get('text') ?? ''),
			named: form.getAll('named').map(String),
			today: todayFor(systemClock)
		});
		return { sorted };
	} catch (err) {
		return assistantFailure(err, locals);
	}
}
