import { error, type RequestEvent } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { systemClock } from '#lib/server/clock.js';
import { ask } from '#lib/server/domain/assistant/ask.js';
import { todayFor } from '#lib/dates/today.js';
import { assistantFailure } from './assistant-failure';

// Home's *Ask* (docs/dev/02 §2.28.8): reads only, as the member, and keeps nothing — no history, no log of question or answer.
export async function askAction({ request, locals }: RequestEvent) {
	const viewer = requireViewer(locals);
	const assistant = locals.services.assistant;
	if (!assistant) error(404, 'Not Found');
	const form = await request.formData();
	try {
		const answer = await ask(assistant.askDeps, viewer, {
			question: String(form.get('question') ?? ''),
			today: todayFor(systemClock),
			language: locals.locale,
			signal: request.signal
		});
		return { answer };
	} catch (err) {
		return assistantFailure(err, locals, request.signal);
	}
}
