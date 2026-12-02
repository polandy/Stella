import { dev } from '$app/env';
import { error } from '@sveltejs/kit';
import { getConfig } from '#lib/server/config.js';
import type { PageServerLoad } from './$types';

/** Activity-indicator workbench: always there in `bun run dev`, in a build only with `DEBUG_PAGES=true`, else 404; its copy stays English outside the catalogue, as no household reaches it (docs/dev/02 §2.19). */
export const load: PageServerLoad = () => {
	if (!dev && !getConfig().debugPages) throw error(404, 'Not found');
	return {};
};
