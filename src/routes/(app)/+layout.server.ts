import { redirect } from '@sveltejs/kit';
import { nextcloudWording } from '#lib/server/i18n/import-wording.js';
import { syncOnOpen } from '#lib/server/nextcloud/sync-on-open.js';
import { readShellPeople } from '#lib/server/shell-people.js';
import type { LayoutServerLoad } from './$types';

// Sends visitors without a session to setup or login (docs/dev/02 §2.1); carries the visible people and tags so pickers answer on the first keystroke (docs/dev/05 §5.4), the household's `timeZone` so server and browser agree on *Today* (§2.22.2), and syncs a due Nextcloud book without waiting (§2.16.3).

/** What the shell invalidates to reload its people (`#lib/sync/people-freshness.js`). */
const PEOPLE_DEPENDENCY = 'app:people';

export const load: LayoutServerLoad = async ({ locals, depends }) => {
	if (!locals.user) {
		const hasUsers = (await locals.services.auth.accounts.countUsers()) > 0;
		throw redirect(302, hasUsers ? '/login' : '/setup');
	}
	depends(PEOPLE_DEPENDENCY);
	const { nextcloud } = locals.services;
	if (nextcloud) {
		void syncOnOpen(nextcloud.link, locals.user, {
			wording: nextcloudWording(locals),
			locale: locals.locale
		});
	}
	const [people, entryTags] = await Promise.all([
		readShellPeople(locals.services.people, locals.user),
		locals.services.story.entryTags.listVisibleTo(locals.user)
	]);
	return {
		user: locals.user,
		...people,
		entryTags,
		immichLibrary: locals.services.immich !== null,
		assistant: locals.services.assistant !== null,
		giftCurrency: locals.services.gifts.currency,
		timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
	};
};
