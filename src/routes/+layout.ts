import { loadCatalog } from '#lib/i18n/translate.js';
import type { LayoutLoad } from './$types';

// Awaited before hydration and navigation renders, so no component translates in a language whose catalogue has not arrived (docs/dev/04 §4.4); on the server it resolves at once.
export const load: LayoutLoad = async ({ data }) => {
	await loadCatalog(data.locale);
	return data;
};
