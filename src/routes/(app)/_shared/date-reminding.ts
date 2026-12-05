import { requireViewer } from '#lib/server/auth/guards.js';
import { ContactGoneError } from '#lib/server/domain/contacts/require-visible.js';
import {
	InvalidImportantDateError,
	setDateReminding
} from '#lib/server/domain/dates/important-dates.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';

// Muting is the date's own remind switch, from Home's list and from the person's page (docs/dev/02 §2.13.2); the form names the person, and the access layer checks it.

async function setReminding(
	event: RequestEvent,
	remind: boolean,
	returnTo: (id: string) => string
) {
	const { request, locals } = event;
	const viewer = requireViewer(locals);
	const form = await request.formData();
	const contactId = form.get('contactId');
	if (typeof contactId !== 'string' || contactId === '') return fail(400, {});
	// No date row means a derived birthday.
	const dateId = form.get('dateId');
	try {
		await setDateReminding(locals.services.records.importantDateDeps, viewer, {
			contactId,
			dateId: typeof dateId === 'string' && dateId !== '' ? dateId : null,
			remind
		});
	} catch (err) {
		if (err instanceof ContactGoneError) throw error(404, say(locals, 'errors.contact.notFound'));
		if (err instanceof InvalidImportantDateError) {
			return fail(400, { dateError: err.phrase(translator(locals)) });
		}
		throw err;
	}
	throw redirect(303, returnTo(contactId));
}

/** The `muteDate` and `unmuteDate` actions, answering with a redirect to where `returnTo` says. */
export function dateRemindingActions(returnTo: (contactId: string) => string) {
	return {
		muteDate: (event: RequestEvent) => setReminding(event, false, returnTo),
		unmuteDate: (event: RequestEvent) => setReminding(event, true, returnTo)
	};
}
