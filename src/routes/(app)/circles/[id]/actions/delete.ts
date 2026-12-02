import { redirect } from '@sveltejs/kit';
import { requireRemover } from '#lib/server/auth/guards.js';
import { CircleGoneError } from '#lib/server/domain/circles/circle-details.js';
import { deleteCircle } from '#lib/server/domain/circles/delete-circle.js';
import type { Actions } from '../$types';

// Its creator may delete a circle, an admin a shared one — checked by the write itself; the member then lands on the circles list (docs/dev/02 §2.4.2).
export const deleteActions = {
	deleteCircle: async ({ params, locals }) => {
		const remover = requireRemover(locals);
		try {
			await deleteCircle(locals.services.circles.deleteCircleDeps, remover, params.id);
		} catch (err) {
			// Already gone — a second tab, a second tap — is done, never a failure (§2.23).
			if (!(err instanceof CircleGoneError)) throw err;
		}
		throw redirect(303, '/circles');
	}
} satisfies Actions;
