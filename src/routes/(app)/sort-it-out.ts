import { error, type RequestEvent } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { systemClock } from '#lib/server/clock.js';
import { sortItOut } from '#lib/server/domain/assistant/sort-it-out.js';
import { todayFor } from '#lib/dates/today.js';
import { assistantFailure } from './assistant-failure';

// Writes nothing — ticked proposals go through the ordinary commands (docs/dev/02 §2.28); a form action only for the session and CSRF rules.
export async function sortItOutAction({ request, locals }: RequestEvent) {
	const viewer = requireViewer(locals);
	const assistant = locals.services.assistant;
	if (!assistant) error(404, 'Not Found');
	const form = await request.formData();
	try {
		const sorted = await sortItOut(assistant.sortItOutDeps, viewer, {
			text: String(form.get('text') ?? ''),
			named: form.getAll('named').map(String),
			selfContactId: locals.user?.selfContactId ?? null,
			today: todayFor(systemClock)
		});
		return { sorted };
	} catch (err) {
		return assistantFailure(err, locals);
	}
}
