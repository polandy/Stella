import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { systemClock } from '#lib/server/clock.js';
import { sortItOut } from '#lib/server/domain/assistant/sort-it-out.js';
import { todayFor } from '#lib/dates/today.js';
import { say } from '#lib/server/i18n/say.js';
import { assistantFailure } from './assistant-failure';

/** The longest text *Sort it out* takes, in characters after trimming. */
const MAX_SORT_TEXT = 4000;

// Writes nothing — ticked proposals go through the ordinary commands (docs/dev/02 §2.28); a form action only for the session and CSRF rules.
export async function sortItOutAction({ request, locals }: RequestEvent) {
	const viewer = requireViewer(locals);
	const assistant = locals.services.assistant;
	if (!assistant) error(404, 'Not Found');
	const form = await request.formData();
	const text = String(form.get('text') ?? '');
	// A browser posts each line break as two characters; the member typed one.
	if (text.replaceAll('\r\n', '\n').trim().length > MAX_SORT_TEXT)
		return fail(400, { assistantError: say(locals, 'assistant.error.tooLong') });
	try {
		const sorted = await sortItOut(assistant.sortItOutDeps, viewer, {
			text,
			named: form.getAll('named').map(String),
			selfContactId: locals.user?.selfContactId ?? null,
			isAdmin: locals.user?.role === 'admin',
			today: todayFor(systemClock),
			signal: request.signal
		});
		return { sorted };
	} catch (err) {
		return assistantFailure(err, locals, request.signal);
	}
}
