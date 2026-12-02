import { error, fail, redirect } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { contactSectionPath } from '#lib/people/sections.js';
import { ContactGoneError } from '#lib/server/domain/contacts/require-visible.js';
import { ignoreMatch } from '#lib/server/domain/immich/ignores.js';
import {
	ImmichLinkRefusedError,
	linkToImmich,
	unlinkFromImmich
} from '#lib/server/domain/immich/links.js';
import { useImmichPhoto } from '#lib/server/domain/immich/use-as-photo.js';
import { InvalidAvatarError } from '#lib/server/domain/media/avatars.js';
import { say, translator } from '#lib/server/i18n/say.js';
import type { Actions } from '../$types';

// The Photos card's Immich menu (docs/dev/02 §2.24.2): any member who can see the person may link or unlink; without Immich configured, neither exists.
export const immichActions = {
	linkImmich: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);
		const deps = locals.services.immich?.immichLinkDeps;
		if (!deps) throw error(404, say(locals, 'errors.notFound'));

		const personId = (await request.formData()).get('immichPersonId');
		try {
			await linkToImmich(
				deps,
				{ userId: viewer.id, householdId: viewer.householdId },
				params.id,
				typeof personId === 'string' ? personId : ''
			);
		} catch (err) {
			if (err instanceof ContactGoneError) throw error(404, say(locals, 'errors.contact.notFound'));
			if (err instanceof ImmichLinkRefusedError)
				return fail(400, { immichError: err.phrase(translator(locals)) });
			throw err;
		}
		throw redirect(303, contactSectionPath(params.id, 'photos'));
	},

	/* Held for the undo window by the card first, like any removal (docs/dev/02 §2.23). */
	ignoreImmichMatch: async ({ request, params, locals }) => {
		const viewer = requireViewer(locals);
		const deps = locals.services.immich?.immichIgnoreDeps;
		if (!deps) throw error(404, say(locals, 'errors.notFound'));

		const personId = (await request.formData()).get('immichPersonId');
		try {
			await ignoreMatch(
				deps,
				{ userId: viewer.id, householdId: viewer.householdId },
				params.id,
				typeof personId === 'string' ? [personId] : []
			);
		} catch (err) {
			if (err instanceof ContactGoneError) throw error(404, say(locals, 'errors.contact.notFound'));
			if (err instanceof ImmichLinkRefusedError)
				return fail(400, { immichError: err.phrase(translator(locals)) });
			throw err;
		}
		return { ignoredImmichMatch: true };
	},

	unlinkImmich: async ({ params, locals }) => {
		const viewer = requireViewer(locals);
		const deps = locals.services.immich?.immichLinkDeps;
		if (!deps) throw error(404, say(locals, 'errors.notFound'));
		try {
			await unlinkFromImmich(
				deps,
				{ userId: viewer.id, householdId: viewer.householdId },
				params.id
			);
		} catch (err) {
			if (err instanceof ContactGoneError) throw error(404, say(locals, 'errors.contact.notFound'));
			throw err;
		}
		throw redirect(303, contactSectionPath(params.id, 'photos'));
	},

	/** The browser names the preview by its signed token, never an Immich id; the use-case checks token, viewer and link before storing (docs/dev/02 §2.24.6). */
	useImmichPhoto: async ({ request, params, locals }) => {
		// Before Immich config or the upload is read, so an anonymous caller is redirected and their upload never decoded.
		const viewer = requireViewer(locals);
		const deps = locals.services.immich?.useImmichPhotoDeps;
		if (!deps) throw error(404, say(locals, 'errors.notFound'));

		const form = await request.formData();
		const token = form.get('token');
		const image = form.get('image');
		const thumb = form.get('thumb');
		if (typeof token !== 'string' || !(image instanceof File) || !(thumb instanceof File)) {
			return fail(400, { photoError: say(locals, 'errors.photo.unreadable') });
		}
		const upload = {
			image: new Uint8Array(await image.arrayBuffer()),
			thumb: new Uint8Array(await thumb.arrayBuffer()),
			width: Number(form.get('width')),
			height: Number(form.get('height'))
		};
		try {
			const kept = await useImmichPhoto(deps, viewer, { contactId: params.id, token, upload });
			// Every refusal reads the same: what changed is not the proxy's to tell.
			if (!kept.ok) return fail(404, { photoError: say(locals, 'errors.photo.fromImmichGone') });
		} catch (err) {
			if (err instanceof InvalidAvatarError)
				return fail(400, { photoError: err.phrase(translator(locals)) });
			throw err;
		}
		throw redirect(303, contactSectionPath(params.id, 'photos'));
	}
} satisfies Actions;
