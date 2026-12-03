import type { Handle, HandleServerError, ServerInit } from '@sveltejs/kit/hooks';
import { DEFAULT_LOCALE, LOCALE_COOKIE, LOCALES } from '#lib/i18n/locales.js';
import { resolveLocale } from '#lib/i18n/resolve.js';
import { loadCatalog } from '#lib/i18n/translate.js';
import {
	clearSessionCookie,
	renewSessionCookie,
	SESSION_COOKIE,
	setLocaleCookie
} from '#lib/server/auth/cookies.js';
import { resolveRequestIdentity } from '#lib/server/auth/request-identity.js';
import { anonymousBodyRefusal } from '#lib/server/http/anonymous-body-limit.js';
import { accessLogFields } from '#lib/server/http/access-log.js';
import { formActionDirective } from '#lib/server/http/csp.js';
import { etagOf, isUnchanged, wantsEtag } from '#lib/server/http/etag.js';
import {
	isUnplanned,
	requestIdFrom,
	unexpectedErrorFields
} from '#lib/server/http/unexpected-error.js';
import { createTranslator } from '#lib/i18n/translate.js';
import { getConfig } from '#lib/server/config.js';
import { utcZoneWarning } from '#lib/server/zone.js';
import { getLogger } from '#lib/server/log/index.js';
import { getServices } from '#lib/server/services/index.js';

// Route protection lives in the (app) group's load guard; under `/api/v1/` the bearer token decides and the cookie is not read.

// Every catalogue loads once before the first request, so the server's `say()` translates synchronously.
export const init: ServerInit = async () => {
	// Read now, so a half-made configuration stops the server at start rather than on the first page.
	getConfig();
	const zoneWarning = utcZoneWarning(Intl.DateTimeFormat().resolvedOptions().timeZone);
	if (zoneWarning) getLogger().warn(zoneWarning);
	await Promise.all(LOCALES.map((locale) => loadCatalog(locale)));
	// Gifts still held as Monica notes or touchpoints become gift records before anyone reads them (docs/dev/02 §2.25.4); once none are left it finds nothing and says nothing.
	await getServices().gifts.convertHeldGifts();
	await tidyAtStart();
};

/** Prunes old command receipts and reconciles the media directory; a failure is logged, never fatal (docs/dev/07 §7.9.1). */
async function tidyAtStart(): Promise<void> {
	const log = getLogger();
	const { offline, media } = getServices();
	try {
		const pruned = await offline.pruneReceipts();
		if (pruned > 0) log.info('pruned command receipts', { count: pruned });
		const { removed, missing } = await media.reconcile();
		if (removed.length > 0) log.info('removed unused media files', { count: removed.length });
		if (missing.length > 0) {
			log.warn('rows without a media file', { count: missing.length, first: missing[0] });
		}
	} catch (error) {
		log.error('start-up tidy failed', {}, error);
	}
}

export const handle: Handle = async (input) => {
	const startedAt = performance.now();
	const answer = await handleRequest(input);
	getLogger().info(
		'request',
		accessLogFields({
			requestId: input.event.locals.requestId,
			method: input.event.request.method,
			url: input.event.request.url,
			status: answer.status,
			durationMs: performance.now() - startedAt
		})
	);
	return answer;
};

const handleRequest: Handle = async ({ event, resolve }) => {
	// First, so even a failure while finding out who is asking is logged under an id.
	event.locals.requestId = requestIdFrom(event.request.headers.get('x-request-id'), () =>
		crypto.randomUUID()
	);
	// The process's one object graph, built on the first request (docs/dev/08 §8.3).
	event.locals.services = getServices();
	const { auth } = event.locals.services;
	const identity = await resolveRequestIdentity(
		{
			apiTokens: auth.apiTokenDeps,
			sessions: auth.sessionDeps,
			findUser: (id) => auth.accounts.findById(id)
		},
		{
			pathname: event.url.pathname,
			authorization: event.request.headers.get('authorization'),
			sessionToken: event.cookies.get(SESSION_COOKIE)
		}
	);
	event.locals.user = identity.user;
	if (identity.staleSessionCookie) clearSessionCookie(event.cookies);
	renewSessionCookie(event.cookies, identity.refreshedSession);
	const viaApi = identity.viaApi;

	// Whoever is not signed in gets a small body cap, not the upload-sized `BODY_SIZE_LIMIT`.
	const refusal = anonymousBodyRefusal(identity.user !== null, event.request);
	if (refusal) return refusal;

	const cookieLocale = event.cookies.get(LOCALE_COOKIE);
	event.locals.locale = resolveLocale({
		user: event.locals.user?.locale,
		cookie: cookieLocale,
		acceptLanguage: event.request.headers.get('accept-language')
	});
	// Only a stored preference writes the cookie the sign-in screen reads, so another device's language change reaches this browser and a visitor who chose nothing keeps following theirs.
	const chosen = event.locals.user?.locale;
	// A script has no browser to remember a language for.
	if (chosen && chosen !== cookieLocale && !viaApi) setLocaleCookie(event.cookies, chosen);

	const response = await resolve(event, {
		// Screen readers and the browser's own translation prompt both go by `<html lang>`.
		transformPageChunk: ({ html }) => html.replace('%lang%', event.locals.locale)
	});
	const answer = await withEtag(event.request, response);
	const csp = answer.headers.get('Content-Security-Policy');
	if (csp) answer.headers.set('Content-Security-Policy', `${csp}; ${signOutFormAction()}`);
	answer.headers.set('X-Content-Type-Options', 'nosniff');
	answer.headers.set('X-Frame-Options', 'DENY');
	answer.headers.set('Referrer-Policy', 'same-origin');
	answer.headers.set('X-Request-Id', event.locals.requestId);
	return answer;
};

/** Unplanned errors only (refusals are answered at their edge): logged once under the request id, the member sees only that id. */
export const handleError: HandleServerError = (caught) => {
	const status = caught.kind === 'framework' ? caught.error.status : 500;
	if (!isUnplanned(caught.kind, status)) return;
	const { error, event } = caught;
	const requestId = event.locals.requestId ?? crypto.randomUUID();
	getLogger().error(
		'unexpected error',
		unexpectedErrorFields({
			requestId,
			status,
			method: event.request.method,
			path: event.url.pathname,
			error
		}),
		error
	);
	// The language may not be settled yet when the failure came early in `handle`.
	const t = createTranslator(event.locals.locale ?? DEFAULT_LOCALE);
	return { message: t('errors.unexpected', { requestId }), requestId };
};

/** Sign-out may hand over to the identity provider's end-session endpoint (docs/dev/04 §4.4). */
function signOutFormAction(): string {
	const { auth, oidc } = getConfig();
	return formActionDirective(auth.oidc && oidc.rpLogout ? oidc.issuer : null);
}

/** A bodiless 304 when the device already holds exactly this data (docs/dev/04 ADR-074); it saves the phone's data, not server time. */
async function withEtag(request: Request, response: Response): Promise<Response> {
	const answer = {
		method: request.method,
		// The request's own address: SvelteKit's `event.url` has `/__data.json` taken off.
		pathname: new URL(request.url).pathname,
		status: response.status,
		contentType: response.headers.get('content-type')
	};
	if (!wantsEtag(answer)) return response;

	const body = new Uint8Array(await response.arrayBuffer());
	const etag = etagOf(body);
	const headers = new Headers(response.headers);
	headers.set('ETag', etag);
	if (isUnchanged(request.headers.get('if-none-match'), etag)) {
		headers.delete('content-length');
		return new Response(null, { status: 304, headers });
	}
	return new Response(body, { status: response.status, statusText: response.statusText, headers });
}
