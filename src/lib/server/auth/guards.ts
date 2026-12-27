import { error, redirect } from '@sveltejs/kit';
import { SIGN_IN_PATH } from '../../undo/submit-action';
import type { Remover, Viewer } from '../access/visibility';
import { say } from '../i18n/say';
import type { AuthUser } from './accounts';

// An anonymous visitor is redirected to login, so a form action posted directly cannot crash; admin-only surfaces (docs/dev/02 §2.17) answer 403 to a member rather than hide.

/** For a route that reads more than who is asking. */
export function requireUser(locals: Pick<App.Locals, 'user'>): AuthUser {
	if (!locals.user) throw redirect(302, SIGN_IN_PATH);
	return locals.user;
}

/** Who is asking, as the access layer takes it (docs/dev/03 §3.7). */
export function requireViewer(locals: Pick<App.Locals, 'user'>): Viewer {
	const { id, householdId } = requireUser(locals);
	return { id, householdId };
}

/** The viewer and whether they are an admin (docs/dev/03 §3.7), the only access rule that looks at the role. */
export function requireRemover(locals: Pick<App.Locals, 'user'>): Remover {
	const user = requireUser(locals);
	return { id: user.id, householdId: user.householdId, isAdmin: user.role === 'admin' };
}

/** The signed-in admin, or a redirect to login / a 403 for members, in their language. */
export function requireAdmin(locals: Pick<App.Locals, 'user' | 'locale'>): AuthUser {
	const user = requireUser(locals);
	if (user.role !== 'admin') throw error(403, say(locals, 'errors.admin.only'));
	return user;
}
