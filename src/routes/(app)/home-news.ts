import { error, type RequestEvent } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import { closeNews, unseenNews } from '#lib/server/domain/household/whats-new.js';
import { askedIn } from '#lib/assistant/ask-link.js';
import type { WelcomeStep } from '#lib/stream/welcome.js';
import { newsIn, type ReleaseNews } from '#lib/whatsnew/news.js';
import { isVersion } from '#lib/whatsnew/parse.js';

/** Whether Home opens on something the notice must not compete with (docs/dev/09 §9.5). */
export function homeIsBusy(
	home: { welcome: readonly WelcomeStep[] | null; compose: boolean },
	params: URLSearchParams
): boolean {
	return home.welcome !== null || home.compose || askedIn(params) !== null;
}

/** What Home's notice shows after an update (docs/dev/09 §9.4); while Home is `busy` with something else it waits, unseen. */
export async function newsForHome(
	locals: App.Locals,
	userId: string,
	busy: boolean
): Promise<ReleaseNews[]> {
	const releases = await unseenNews(locals.services.whatsNew.whatsNewDeps, userId);
	return busy ? [] : newsIn(releases, locals.locale);
}

/** *Got it*: posts the newest version the notice showed. */
export async function closeNewsAction({
	request,
	locals
}: Pick<RequestEvent, 'request' | 'locals'>) {
	const viewer = requireViewer(locals);
	const drawn = (await request.formData()).get('version');
	if (typeof drawn !== 'string' || !isVersion(drawn)) error(400);
	await closeNews(locals.services.whatsNew.whatsNewDeps, viewer.id, drawn);
	return { newsClosed: true };
}
