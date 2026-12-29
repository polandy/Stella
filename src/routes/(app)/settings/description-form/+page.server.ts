import { error, fail } from '@sveltejs/kit';
import { wholeSeconds } from '#lib/assistant/form-page.js';
import { normalizedForm } from '#lib/assistant/uniform.js';
import { STOCK_DESCRIPTION_MAX } from '#lib/gifts/stock.js';
import { requireAdmin, requireRemover, requireViewer } from '#lib/server/auth/guards.js';
import { AssistantAnswerUnreadableError } from '#lib/server/domain/assistant/ports.js';
import { uniformDescription } from '#lib/server/domain/assistant/uniform.js';
import { InvalidGiftError } from '#lib/server/domain/gifts/gifts.js';
import {
	descriptionFormOf,
	InvalidDescriptionFormError,
	setDescriptionForm
} from '#lib/server/domain/household/description-form.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { assistantFailure } from '../../assistant-failure';
import type { Actions, PageServerLoad } from './$types';

// The household's form for a description (docs/dev/02 §2.28.17): every member reads it, an admin changes and tries it.

/** Without an assistant there is nothing to set. */
function assistantOf(locals: App.Locals) {
	const assistant = locals.services.assistant;
	if (!assistant) error(404, 'Not Found');
	return assistant;
}

// A posted textarea breaks lines with CRLF.
const posted = (data: FormData, name: string) =>
	String(data.get(name) ?? '').replaceAll('\r\n', '\n');

export const load: PageServerLoad = async ({ locals }) => {
	const viewer = requireViewer(locals);
	const { summary } = assistantOf(locals);
	const stored = await descriptionFormOf(locals.services.household.descriptionFormDeps, viewer);
	const fallback = say(locals, 'assistant.form.default');
	return {
		form: stored ?? fallback,
		fallback,
		isDefault: stored === null,
		isAdmin: requireRemover(locals).isAdmin,
		summary
	};
};

function refusalOf(
	why: NonNullable<AssistantAnswerUnreadableError['why']> | 'unreadable',
	locals: App.Locals
) {
	if (why === 'long') {
		return say(locals, 'assistant.form.try.why.long', { max: STOCK_DESCRIPTION_MAX });
	}
	return say(locals, `assistant.form.try.why.${why}`);
}

export const actions: Actions = {
	save: async ({ request, locals }) => {
		requireAdmin(locals);
		assistantOf(locals);
		const form = posted(await request.formData(), 'form');
		// The default is stored as none, so a later, better default reaches the household.
		const isDefault = normalizedForm(form) === say(locals, 'assistant.form.default');
		try {
			await setDescriptionForm(
				locals.services.household.descriptionFormDeps,
				requireRemover(locals),
				isDefault ? null : form
			);
		} catch (err) {
			if (!(err instanceof InvalidDescriptionFormError)) throw err;
			return fail(400, { saveError: err.phrase(translator(locals)), form });
		}
		return { saved: true };
	},

	// The form as it stands in the field, saved or not; nothing is stored.
	try: async ({ request, locals }) => {
		requireAdmin(locals);
		const { uniformDeps } = assistantOf(locals);
		const data = await request.formData();
		const form = posted(data, 'form');
		if (normalizedForm(form) === '') {
			return fail(400, { tryError: say(locals, 'errors.form.empty') });
		}
		const started = performance.now();
		try {
			const text = await uniformDescription(uniformDeps, {
				text: posted(data, 'example'),
				form,
				signal: request.signal
			});
			return { tried: { text, seconds: wholeSeconds(performance.now() - started) } };
		} catch (err) {
			if (err instanceof InvalidGiftError || err instanceof InvalidDescriptionFormError) {
				return fail(400, { tryError: err.phrase(translator(locals)) });
			}
			if (err instanceof AssistantAnswerUnreadableError) {
				return fail(502, { assistantError: refusalOf(err.why ?? 'unreadable', locals) });
			}
			return assistantFailure(err, locals, request.signal);
		}
	}
};
