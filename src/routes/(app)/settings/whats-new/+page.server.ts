import { requireViewer } from '#lib/server/auth/guards.js';
import { openAllNews } from '#lib/server/domain/household/whats-new.js';
import { newsIn } from '#lib/whatsnew/news.js';
import type { PageServerLoad } from './$types';

// The full list (docs/dev/09 §9.4); this load stores it as seen, so links here never preload it.
export const load: PageServerLoad = async ({ locals }) => {
	const viewer = requireViewer(locals);
	const { running, releases } = await openAllNews(locals.services.whatsNew.whatsNewDeps, viewer.id);
	return { running, news: newsIn(releases, locals.locale) };
};
