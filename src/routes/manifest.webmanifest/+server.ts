import { json, type RequestHandler } from '@sveltejs/kit';
import { createTranslator } from '#lib/i18n/translate.js';
import { buildManifest } from '#lib/pwa/manifest.js';

// A route so the launcher name is translated (docs/dev/02 §2.18); outside both groups, as any page fetches it and it says nothing about the household.

/** Cached briefly so a cold install does not wait on the app, but a language change is not stuck for long. */
const CACHE_SECONDS = 60 * 60;

export const GET: RequestHandler = ({ locals }) =>
	json(buildManifest(createTranslator(locals.locale)), {
		headers: {
			'content-type': 'application/manifest+json',
			'cache-control': `private, max-age=${CACHE_SECONDS}`
		}
	});
