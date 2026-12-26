import { error, fail } from '@sveltejs/kit';
import * as v from 'valibot';
import { requireViewer } from '#lib/server/auth/guards.js';
import { answerConflict, conflictsToShow } from '#lib/server/domain/nextcloud/conflicts.js';
import { THUMB_MAX_BYTES } from '#lib/server/domain/media/avatars.js';
import { nextcloudWording } from '#lib/server/i18n/import-wording.js';
import { say } from '#lib/server/i18n/say.js';
import type { Actions, PageServerLoad } from './$types';

// Nextcloud sync differences (docs/dev/02 §2.16.3): until answered, Stella keeps its side and the card is left as is; no page without a linked book.

function nextcloudOf(locals: App.Locals) {
	const nextcloud = locals.services.nextcloud;
	if (!nextcloud) throw error(404, say(locals, 'nextcloud.error.notLinked'));
	return nextcloud;
}

export const load: PageServerLoad = async ({ locals }) => {
	const viewer = requireViewer(locals);
	const nextcloud = nextcloudOf(locals);
	return { conflicts: await conflictsToShow(nextcloud.conflictAnswerDeps, viewer) };
};

const AnswerSchema = v.object({
	contactId: v.pipe(v.string(), v.minLength(1)),
	kind: v.picklist(['firstName', 'lastName', 'birthday', 'photo']),
	take: v.picklist(['stella', 'card'])
});

export const actions: Actions = {
	answer: async ({ request, locals }) => {
		const viewer = requireViewer(locals);
		const nextcloud = nextcloudOf(locals);
		const parsed = v.safeParse(AnswerSchema, Object.fromEntries(await request.formData()));
		if (!parsed.success) return fail(400, { error: say(locals, 'nextcloud.conflicts.gone') });

		const outcome = await answerConflict(nextcloud.conflictAnswerDeps, {
			viewer,
			...parsed.output,
			wording: nextcloudWording(locals),
			locale: locals.locale
		});
		if (outcome === 'unstorable') {
			const kb = THUMB_MAX_BYTES / 1000;
			return fail(422, { error: say(locals, 'nextcloud.conflicts.photoUnstorable', { kb }) });
		}
		// Someone else may have answered it a moment before; the list reloads either way.
		if (outcome === 'gone') return fail(409, { error: say(locals, 'nextcloud.conflicts.gone') });
		return { answered: parsed.output.contactId };
	}
};
