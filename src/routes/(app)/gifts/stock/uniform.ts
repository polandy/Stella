import { error, fail, type RequestEvent } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { AssistantTimedOutError } from '#lib/server/domain/assistant/ports.js';
import { uniformDescription } from '#lib/server/domain/assistant/uniform.js';
import { InvalidGiftError } from '#lib/server/domain/gifts/gifts.js';
import {
	descriptionFormOf,
	InvalidDescriptionFormError
} from '#lib/server/domain/household/description-form.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { assistantFailure } from '../../assistant-failure';

// *Use our form* (docs/dev/02 §2.28.17): the posted text rewritten in the household's form; nothing is stored or logged.
export async function uniformAction({ request, locals }: RequestEvent) {
	const viewer = requireViewer(locals);
	const assistant = locals.services.assistant;
	if (!assistant) error(404, 'Not Found');
	const posted = await request.formData();
	const form =
		(await descriptionFormOf(locals.services.household.descriptionFormDeps, viewer)) ??
		say(locals, 'assistant.form.default');
	try {
		const uniform = await uniformDescription(assistant.uniformDeps, {
			text: String(posted.get('text') ?? ''),
			form,
			signal: request.signal
		});
		return { uniform };
	} catch (err) {
		// Said apart from unreachable, which the row words differently.
		if (err instanceof AssistantTimedOutError)
			return fail(504, { assistantError: err.phrase(translator(locals)) });
		if (err instanceof InvalidGiftError || err instanceof InvalidDescriptionFormError)
			return fail(400, { assistantError: err.phrase(translator(locals)) });
		return assistantFailure(err, locals, request.signal);
	}
}
