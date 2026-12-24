import { requireViewer } from '#lib/server/auth/guards.js';
import { ContactGoneError } from '#lib/server/domain/contacts/require-visible.js';
import {
	clearOccasionEntry,
	putOnOccasionList,
	takeOffOccasionList,
	UnknownOccasionError,
	type OccasionListDeps,
	type OccasionPersonInput
} from '#lib/server/domain/gifts/occasion-list.js';
import { say, translator } from '#lib/server/i18n/say.js';
import { error, fail, redirect, type RequestEvent } from '@sveltejs/kit';

// Who stands on the Christmas list by hand, or off it, and the undo of both (docs/dev/02 §2.25.18); the form names the person, the use-case checks it.

type Write = (
	deps: OccasionListDeps,
	viewer: Parameters<typeof putOnOccasionList>[1],
	input: OccasionPersonInput
) => Promise<void>;

async function run(event: RequestEvent, write: Write, back: string) {
	const { request, locals } = event;
	const viewer = requireViewer(locals);
	const contactId = (await request.formData()).get('contactId');
	if (typeof contactId !== 'string' || contactId === '') return fail(400, {});
	try {
		await write(locals.services.gifts.occasionListDeps, viewer, {
			occasion: 'christmas',
			contactId
		});
	} catch (err) {
		if (err instanceof ContactGoneError) throw error(404, say(locals, 'errors.contact.notFound'));
		if (err instanceof UnknownOccasionError) {
			return fail(400, { listError: err.phrase(translator(locals)) });
		}
		throw err;
	}
	throw redirect(303, back);
}

/** The `putOnList`, `takeOffList` and `clearListEntry` actions, redirecting to `back`. */
export function occasionListActions(back: string) {
	return {
		putOnList: (event: RequestEvent) => run(event, putOnOccasionList, back),
		takeOffList: (event: RequestEvent) => run(event, takeOffOccasionList, back),
		clearListEntry: (event: RequestEvent) => run(event, clearOccasionEntry, back)
	};
}
