import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { todayFor } from '#lib/dates/today.js';
import { requireViewer } from '#lib/server/auth/guards.js';
import { systemClock } from '#lib/server/clock.js';
import { suggestForStock } from '#lib/server/domain/assistant/suggest-for-stock.js';
import { say } from '#lib/server/i18n/say.js';
import { textOf } from '../../_shared/command-form';
import { assistantFailure } from '../../assistant-failure';

// *Who could this suit?* on an item and *Ask the assistant* on a person's card (docs/dev/02 §2.28.18): a read, asked for by a tap; nothing is stored or logged.
export async function suggestAction({ request, locals }: RequestEvent) {
	const viewer = requireViewer(locals);
	const assistant = locals.services.assistant;
	if (!assistant) error(404, 'Not Found');
	const form = await request.formData();
	const stockId = textOf(form, 'stockItemId');
	const personId = textOf(form, 'contactId');
	if (!stockId === !personId) error(400, 'Bad Request');
	try {
		const suggestions = await suggestForStock(assistant.suggestDeps, viewer, {
			...(stockId ? { stockId } : { personId: personId! }),
			today: todayFor(systemClock),
			language: locals.locale,
			signal: request.signal
		});
		if (suggestions) return { suggestions };
	} catch (err) {
		return assistantFailure(err, locals, request.signal);
	}
	// Never offered for one's own person, so no page of Stella's asks for that.
	if (!stockId) error(404, 'Not Found');
	return fail(404, { assistantError: say(locals, 'errors.stock.gone') });
}
