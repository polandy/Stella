import { fail } from '@sveltejs/kit';
import { changeBlurPrivate } from '#lib/server/auth/accounts.js';
import { requireAdmin, requireUser, requireViewer } from '#lib/server/auth/guards.js';
import { say, translator } from '#lib/server/i18n/say.js';
import {
	setSelfContact,
	UnknownSelfContactError
} from '#lib/server/domain/household/self-contact.js';
import { countKnownByAFirstNameOnly } from '#lib/server/domain/contacts/directory.js';
import { countLastNames } from '#lib/server/domain/contacts/last-names.js';
import { waitingConflicts } from '#lib/server/domain/nextcloud/conflicts.js';
import { APP_VERSION } from '#lib/version.js';
import type { Actions, PageServerLoad } from './$types';

/** The release check is a promise (docs/dev/02 §2.17.1) so Settings opens at once even when GitHub cannot be reached. */
export const load: PageServerLoad = async ({ locals }) => {
	const user = requireUser(locals);
	const check = locals.services.release.updateCheck;
	const viewer = requireViewer(locals);
	// How many are left to tidy up, so the card says whether opening it is worth it.
	const nextcloud = locals.services.nextcloud;
	const [firstNameOnlyCount, lastNames, nextcloudConflicts] = await Promise.all([
		countKnownByAFirstNameOnly(locals.services.people.contactDirectoryDeps, viewer),
		countLastNames(locals.services.people.surnameReviewDeps, viewer),
		// Null without a linked Nextcloud book, and then its card is not there at all.
		nextcloud ? waitingConflicts(nextcloud.conflictAnswerDeps, viewer).then((c) => c.length) : null
	]);
	return {
		isAdmin: user.role === 'admin',
		firstNameOnlyCount,
		lastNames,
		nextcloudConflicts,
		version: APP_VERSION,
		update: check?.status() ?? null,
		// Streamed like the release check; null without Immich, and then the section is absent (docs/dev/02 §2.24.1).
		immich: locals.services.immich?.connection.status() ?? null,
		// What the operator configured (docs/dev/02 §2.28.7), the key masked; null without one.
		assistant: locals.services.assistant?.summary ?? null
	};
};

export const actions: Actions = {
	/* "Which of these people am I?" (docs/dev/02 §2.1.3). An empty pick clears the link. */
	setSelf: async ({ request, locals }) => {
		const user = requireUser(locals);
		const viewer = requireViewer(locals);

		const contactId = (await request.formData()).get('contactId');
		try {
			const saved = await setSelfContact(
				locals.services.people.selfContactDeps,
				viewer,
				typeof contactId === 'string' ? contactId : null
			);
			// The load functions re-run in this request off `locals`; without this they would answer with the old pick.
			locals.user = { ...user, selfContactId: saved };
		} catch (err) {
			if (err instanceof UnknownSelfContactError)
				return fail(400, { selfError: err.phrase(translator(locals)) });
			throw err;
		}

		return { selfSaved: say(locals, 'settings.self.saved') };
	},

	/* Deletes media files no row names and lists rows without a file (docs/dev/07 §7.9.1); admin only. */
	reconcileMedia: async ({ locals }) => {
		requireAdmin(locals);
		const { removed, missing, heldBack } = await locals.services.media.reconcile();
		return {
			tidyResult: say(locals, 'settings.data.tidyResult', {
				removed: removed.length,
				missing: missing.length
			}),
			tidyHeld: heldBack ? say(locals, 'settings.data.tidyHeld') : null,
			tidyMissing:
				missing.length > 0
					? say(locals, 'settings.data.tidyMissing', { keys: missing.join(', ') })
					: null
		};
	},

	/* *Blur my private entries* (docs/dev/02 §2.10.1), the member's own. The switch posts `on` or nothing. */
	setBlur: async ({ request, locals }) => {
		const user = requireUser(locals);
		const on = (await request.formData()).get('blur') === 'on';
		const saved = await changeBlurPrivate(locals.services.auth.accountDeps, user.id, on);
		// The layout re-runs inside this request off the hook's `locals`, as for `setSelf`.
		locals.user = { ...user, blurPrivate: saved };
		return { blurSaved: saved };
	}
};
