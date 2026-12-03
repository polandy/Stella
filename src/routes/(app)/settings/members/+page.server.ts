import { error, fail } from '@sveltejs/kit';
import { requireAdmin, requireRemover, requireUser } from '#lib/server/auth/guards.js';
import {
	createInvitation,
	listOpenInvitations,
	revokeInvitation
} from '#lib/server/auth/invitations.js';
import {
	CannotRemoveYourselfError,
	listMemberAccounts,
	memberRemovalPreview,
	memberRestorePreview,
	MemberGoneError,
	MemberNotFormerError,
	removeMember,
	restoreMember,
	type MemberRemovalPreview,
	type MemberRestorePreview
} from '#lib/server/domain/household/remove-member.js';
import { say, translator } from '#lib/server/i18n/say.js';
import type { Actions, PageServerLoad } from './$types';

/** Every member sees the page; an admin also gets what removing or restoring each member would mean, so neither confirm step needs a second request (docs/dev/02 §2.1). */
export const load: PageServerLoad = async ({ locals }) => {
	const user = requireUser(locals);
	const remover = requireRemover(locals);
	const deps = locals.services.household.memberAccountDeps;
	const { current, former } = await listMemberAccounts(deps, remover);

	const previews: Record<string, MemberRemovalPreview> = {};
	const restorePreviews: Record<string, MemberRestorePreview> = {};
	if (remover.isAdmin) {
		for (const member of current.filter((m) => m.id !== user.id)) {
			previews[member.id] = await memberRemovalPreview(deps, remover, member.id);
		}
		for (const member of former) {
			restorePreviews[member.id] = await memberRestorePreview(deps, remover, member.id);
		}
	}
	const { invitationDeps, methods } = locals.services.auth;
	// A link makes an account with a password, so it means nothing while local sign-in is off.
	const inviteEnabled = remover.isAdmin && methods.local;
	return {
		inviteEnabled,
		invitations: inviteEnabled ? await listOpenInvitations(invitationDeps, user.householdId) : [],
		viewerId: user.id,
		isAdmin: remover.isAdmin,
		current,
		former,
		previews,
		restorePreviews
	};
};

export const actions: Actions = {
	/* A new single-use link; its token is shown here and nowhere else, as only its hash is kept (docs/dev/02 §2.1). */
	invite: async ({ locals }) => {
		const admin = requireAdmin(locals);
		const { invitationDeps, methods } = locals.services.auth;
		if (!methods.local) throw error(404, say(locals, 'errors.notFound'));
		const { token, expiresAt } = await createInvitation(invitationDeps, admin);
		return { invited: { path: `/invite/${token}`, expiresAt } };
	},

	/* Revoke an open link; one already used, expired or revoked answers 404, which the page reads as done. */
	revoke: async ({ request, locals }) => {
		const admin = requireAdmin(locals);
		const id = (await request.formData()).get('invitationId');
		if (typeof id !== 'string' || id === '')
			return fail(400, { error: say(locals, 'errors.form.checkAndRetry') });
		const revoked = await revokeInvitation(
			locals.services.auth.invitationDeps,
			admin.householdId,
			id
		);
		return revoked ? { revoked: id } : fail(404, { revoked: id });
	},

	/* Remove a member; one already gone answers 404, which the page reads as done (§2.23). */
	remove: async ({ request, locals }) => {
		requireAdmin(locals);
		const memberId = (await request.formData()).get('memberId');
		if (typeof memberId !== 'string' || memberId === '')
			return fail(400, { error: say(locals, 'errors.form.checkAndRetry') });

		try {
			await removeMember(
				locals.services.household.memberAccountDeps,
				requireRemover(locals),
				memberId
			);
		} catch (err) {
			if (err instanceof MemberGoneError) return fail(404, { removed: memberId });
			if (err instanceof CannotRemoveYourselfError)
				return fail(400, { error: err.phrase(translator(locals)) });
			throw err;
		}
		return { removed: memberId };
	},

	/* Restore a former member; one already back answers 404, which the page reads as done. */
	restore: async ({ request, locals }) => {
		requireAdmin(locals);
		const memberId = (await request.formData()).get('memberId');
		if (typeof memberId !== 'string' || memberId === '')
			return fail(400, { error: say(locals, 'errors.form.checkAndRetry') });

		try {
			await restoreMember(
				locals.services.household.memberAccountDeps,
				requireRemover(locals),
				memberId
			);
		} catch (err) {
			if (err instanceof MemberNotFormerError) return fail(404, { restored: memberId });
			throw err;
		}
		return { restored: memberId };
	}
};
