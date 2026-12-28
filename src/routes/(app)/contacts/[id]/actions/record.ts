import { error, fail, redirect } from '@sveltejs/kit';
import * as v from 'valibot';
import {
	requireAdmin,
	requireRemover,
	requireUser,
	requireViewer
} from '#lib/server/auth/guards.js';
import type { Command } from '#lib/commands/commands.js';
import { systemClock } from '#lib/server/clock.js';
import { dispatchCommand } from '#lib/server/domain/commands/dispatch.js';
import { MergeRevealsPrivateError } from '#lib/server/domain/contacts/merge-plan.js';
import { DeleteRevealsSurpriseError } from '#lib/server/domain/contacts/remove-contact.js';
import { ulidGenerator } from '#lib/server/id.js';
import {
	setSelfContact,
	UnknownSelfContactError
} from '#lib/server/domain/household/self-contact.js';
import { say, translator } from '#lib/server/i18n/say.js';
import type { Actions } from '../$types';

/** The command as the member with the rights their account has. */
function dispatched(locals: App.Locals, command: Command) {
	const { id: userId, householdId, isAdmin } = requireRemover(locals);
	const actor = { userId, householdId, isAdmin, locale: locals.locale };
	return dispatchCommand(locals.services.offline.commandDeps, actor, command);
}

/** A press of the page is a command of its own, sent once. */
const sentNow = () => ({ id: ulidGenerator.next(), issuedAt: systemClock.now() });

/** As `dispatched`; a person out of reach is not found. */
async function onThisPerson(locals: App.Locals, command: Command): Promise<void> {
	const outcome = await dispatched(locals, command);
	if (outcome.status !== 'applied') throw error(404, say(locals, 'errors.contact.notFound'));
}

/** The record itself, from the foot of the profile card (docs/dev/02 §2.2, §2.1.3). */
export const recordActions = {
	// Admin only like deleting, as it ends a record with no way back (docs/dev/02 §2.2); the use-case holds the rule (`canMergeContacts`).
	merge: async ({ request, params, locals }) => {
		requireAdmin(locals);
		const parsed = v.safeParse(
			v.object({
				mergedId: v.pipe(v.string(), v.minLength(1)),
				confirmReveal: v.optional(v.string())
			}),
			Object.fromEntries(await request.formData())
		);
		if (!parsed.success) return fail(400, { mergeError: say(locals, 'errors.merge.choose') });

		const { mergedId, confirmReveal } = parsed.output;
		const outcome = await dispatched(locals, {
			...sentNow(),
			type: 'contact.merge',
			payload: { contactId: params.id, mergedId, confirmReveal: confirmReveal !== undefined }
		});
		// The pick comes back, so the step reopens with it and says why (docs/dev/05 §5.5).
		if (outcome.status === 'busy')
			return fail(400, { mergeError: say(locals, 'errors.merge.failed'), mergedId });
		if (outcome.status === 'refused')
			return fail(400, {
				mergeError: outcome.reason(translator(locals)),
				mergedId,
				mergeNeedsConfirm: outcome.error instanceof MergeRevealsPrivateError
			});
		throw redirect(303, `/contacts/${params.id}`);
	},

	// Admin only, as it cannot be taken back; the visibility scope still applies, so an admin cannot reach another member's private contact (`canDeleteContact`).
	delete: async ({ params, locals }) => {
		requireAdmin(locals);
		const outcome = await dispatched(locals, {
			...sentNow(),
			type: 'contact.remove',
			payload: { contactId: params.id }
		});
		if (outcome.status === 'refused' && outcome.error instanceof DeleteRevealsSurpriseError)
			return fail(400, { deleteError: outcome.reason(translator(locals)) });
		if (outcome.status !== 'applied') throw error(404, say(locals, 'errors.contact.notFound'));
		throw redirect(303, '/contacts');
	},

	// Archived people leave the lists but keep their page, the graph and derived kinship (docs/dev/02 §2.2, docs/dev/04 §4.9).
	archive: async ({ params, locals }) => {
		await onThisPerson(locals, {
			...sentNow(),
			type: 'contact.archive',
			payload: { contactId: params.id }
		});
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
		await onThisPerson(locals, {
			...sentNow(),
			type: 'contact.restore',
			payload: { contactId: params.id }
		});
		throw redirect(303, `/contacts/${params.id}`);
	}
} satisfies Actions;
