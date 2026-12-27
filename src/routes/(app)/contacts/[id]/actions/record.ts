import { error, fail, redirect } from '@sveltejs/kit';
import * as v from 'valibot';
import {
	requireAdmin,
	requireRemover,
	requireUser,
	requireViewer
} from '#lib/server/auth/guards.js';
import { archiveContact, restoreContact } from '#lib/server/domain/contacts/contacts.js';
import {
	MergeRevealsPrivateError,
	MergeWouldHideRecordsError
} from '#lib/server/domain/contacts/merge-plan.js';
import {
	DeleteRevealsSurpriseError,
	deleteContact,
	mergeContacts
} from '#lib/server/domain/contacts/remove-contact.js';
import { pruneOrphanTags } from '#lib/server/domain/tags/tags.js';
import {
	setSelfContact,
	UnknownSelfContactError
} from '#lib/server/domain/household/self-contact.js';
import { say, translator } from '#lib/server/i18n/say.js';
import type { Actions } from '../$types';

/** The record itself, from the foot of the profile card (docs/dev/02 §2.2, §2.1.3). */
export const recordActions = {
	// Admin only like deleting, as it ends a record with no way back (docs/dev/02 §2.2); the use-case holds the rule (`canMergeContacts`).
	merge: async ({ request, params, locals }) => {
		requireAdmin(locals);
		const remover = requireRemover(locals);
		const parsed = v.safeParse(
			v.object({
				mergedId: v.pipe(v.string(), v.minLength(1)),
				confirmReveal: v.optional(v.string())
			}),
			Object.fromEntries(await request.formData())
		);
		if (!parsed.success) return fail(400, { mergeError: say(locals, 'errors.merge.choose') });

		let merged: boolean;
		try {
			merged = await mergeContacts(
				locals.services.people.contactDeps,
				remover,
				params.id,
				parsed.output.mergedId,
				parsed.output.confirmReveal !== undefined
			);
		} catch (err) {
			if (!(err instanceof MergeWouldHideRecordsError || err instanceof MergeRevealsPrivateError)) {
				throw err;
			}
			// The pick comes back, so the step reopens with it and says why (docs/dev/05 §5.5).
			const mergedId = parsed.output.mergedId;
			return fail(400, {
				mergeError: err.phrase(translator(locals)),
				mergedId,
				mergeNeedsConfirm: err instanceof MergeRevealsPrivateError
			});
		}
		if (!merged) {
			const mergedId = parsed.output.mergedId;
			return fail(400, { mergeError: say(locals, 'errors.merge.failed'), mergedId });
		}
		throw redirect(303, `/contacts/${params.id}`);
	},

	// Admin only, as it cannot be taken back; the visibility scope still applies, so an admin cannot reach another member's private contact (`canDeleteContact`).
	delete: async ({ params, locals }) => {
		const user = requireAdmin(locals);
		const remover = requireRemover(locals);
		let done: boolean;
		try {
			done = await deleteContact(locals.services.people.deleteContactDeps, remover, params.id);
		} catch (err) {
			if (!(err instanceof DeleteRevealsSurpriseError)) throw err;
			return fail(400, { deleteError: err.phrase(translator(locals)) });
		}
		if (!done) throw error(404, say(locals, 'errors.contact.notFound'));
		// Their tag assignments went by cascade, so a tag they last carried is orphaned here rather than by `unassignTag` (docs/dev/02 §2.8).
		await pruneOrphanTags(locals.services.records.tagDeps, user.householdId);
		throw redirect(303, '/contacts');
	},

	// Archived people leave the lists but keep their page, the graph and derived kinship (docs/dev/02 §2.2, docs/dev/04 §4.9).
	archive: async ({ params, locals }) => {
		const viewer = requireViewer(locals);
		const done = await archiveContact(locals.services.people.contactDeps, viewer, params.id);
		if (!done) throw error(404, say(locals, 'errors.contact.notFound'));
		throw redirect(303, `/contacts/${params.id}`);
	},

	// Toggles, so a wrong pick is undone where it was made (docs/dev/02 §2.1.3).
	setSelf: async ({ params, locals }) => {
		const user = requireUser(locals);
		const viewer = requireViewer(locals);
		const alreadyMe = user.selfContactId === params.id;

		try {
			await setSelfContact(
				locals.services.people.selfContactDeps,
				viewer,
				alreadyMe ? null : params.id
			);
		} catch (err) {
			if (err instanceof UnknownSelfContactError)
				return fail(400, { error: err.phrase(translator(locals)) });
			throw err;
		}

		throw redirect(303, `/contacts/${params.id}`);
	},

	restore: async ({ params, locals }) => {
		const viewer = requireViewer(locals);
		const done = await restoreContact(locals.services.people.contactDeps, viewer, params.id);
		if (!done) throw error(404, say(locals, 'errors.contact.notFound'));
		throw redirect(303, `/contacts/${params.id}`);
	}
} satisfies Actions;
