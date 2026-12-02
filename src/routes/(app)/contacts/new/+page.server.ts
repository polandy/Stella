import { fail, redirect } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { createTranslator } from '#lib/i18n/translate.js';
import { readCommand } from '#lib/server/commands/parse.js';
import { fromFormData } from '#lib/commands/form-data.js';
import { ContactAddSchema } from '#lib/commands/person-payloads.js';
import { systemClock } from '#lib/server/clock.js';
import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { ulidGenerator } from '#lib/server/id.js';
import { readNewPersonRequest } from '#lib/people/new-person.js';
import { todayFor } from '#lib/dates/today.js';
import type { Actions, PageServerLoad } from './$types';

// A `contact.add` command, so the form can keep a person on the phone (§2.18); `?name=` starts from a search, `?self=1` records the person as the member (§2.1.3).

export const load: PageServerLoad = async ({ locals, url }) => {
	requireViewer(locals);
	return { ...readNewPersonRequest(url.searchParams), today: todayFor(systemClock) };
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const viewer = requireViewer(locals);

		// A command (docs/dev/04 §4.11.2) named by the form; `isSelf` is posted only for the member adding themselves.
		const form = await request.formData();
		const reading = readCommand({
			id: form.get('commandId') || ulidGenerator.next(),
			type: 'contact.add',
			payload: fromFormData(ContactAddSchema, form),
			issuedAt: systemClock.now()
		});
		const t = createTranslator(locals.locale);
		if (!reading.ok) {
			// A field that does not read is the form's to fix; a person with nothing to be called by is refused as a whole.
			const fieldWrong = reading.part === 'payload' && reading.field !== null;
			return fail(400, {
				error: t(fieldWrong ? 'errors.form.checkAndRetry' : 'errors.contact.needAName')
			});
		}
		const { command } = reading;
		// An existing person to link right after creating (docs/dev/02 §2.2.1); not the command's.
		const relate = form.get('relateTo');
		const relateTo = typeof relate === 'string' ? relate.trim() : '';
		const author = {
			userId: viewer.id,
			householdId: viewer.householdId,
			locale: locals.locale
		};
		const outcome = await dispatchCommand(locals.services.offline.commandDeps, author, command);
		if (outcome.status !== 'applied') {
			return fail(400, {
				error: outcome.status === 'refused' ? outcome.reason(t) : t('errors.contact.needAName')
			});
		}
		const id = outcome.result.contactId;

		throw redirect(
			303,
			relateTo ? `/contacts/${id}?relate=${encodeURIComponent(relateTo)}` : `/contacts/${id}`
		);
	}
};
