// Every fold is a link, so the review works without JavaScript and survives a reload; built and read only here (docs/dev/04 ADR-010).

/** The review runs only when asked for, so the pass itself hangs on the URL. */
export const REVIEW_PARAM = 'review';

/** The person search, applied to the computed groups rather than to a second rule pass. */
export const QUERY_PARAM = 'q';

/** The key of the last group on the previous page — a key, never an offset (see `paging.ts`). */
const AFTER_PARAM = 'after';

/** The key of the first group on the next page, for walking backwards. */
const BEFORE_PARAM = 'before';

/** The declined log, once it has outgrown the drawer inside the list. */
const DECLINED_PARAM = 'declined';

/** Where the review lives. */
const REVIEW_BASE = '/settings/relationships';

/** The place travels in the body, as a form action drops the query string; `reviewHref` builds the path, so a tampered field only lands back here. */
export const RETURN_TO_FIELD = 'returnTo';

/** A place inside the review: which fold, filtered how, at which cursor. */
export interface ReviewLocation {
	query?: string | null;
	after?: string | null;
	before?: string | null;
	/** The declined log rather than the open list. */
	declined?: boolean;
}

/** Always carries `review`, or the link would close the pass. */
export function reviewHref(at: ReviewLocation = {}): string {
	const params = new URLSearchParams();
	params.set(REVIEW_PARAM, '');
	if (at.declined) params.set(DECLINED_PARAM, '');
	if (at.query) params.set(QUERY_PARAM, at.query);
	if (at.after) params.set(AFTER_PARAM, at.after);
	else if (at.before) params.set(BEFORE_PARAM, at.before);
	// `review=` and `declined=` are presence flags; the trailing `=` is noise in a shared link.
	return `${REVIEW_BASE}?${params.toString().replace(/=(?=&|$)/g, '')}`;
}

/** Ignores everything else, so SvelteKit's `/action` never reaches the redirect. */
export function reviewLocationFrom(params: URLSearchParams): ReviewLocation {
	return {
		query: params.get(QUERY_PARAM),
		after: params.get(AFTER_PARAM),
		before: params.get(BEFORE_PARAM),
		declined: params.has(DECLINED_PARAM)
	};
}

/** Drops what the fold does not use: the declined log takes no search. */
export const placeOf = (at: ReviewLocation): ReviewLocation =>
	at.declined ? { declined: true, after: at.after, before: at.before } : at;

/** True when the reader has asked for the pass at all. Closed, the screen runs no rules. */
export const reviewIsOpen = (params: URLSearchParams): boolean => params.has(REVIEW_PARAM);

/** The review's own query string, for a form to carry back in `RETURN_TO_FIELD`. */
export const reviewQuery = (at: ReviewLocation = {}): string =>
	reviewHref(at).slice(REVIEW_BASE.length + 1);

/** Where an answer returns to, rebuilt from what the form carried. Never an arbitrary URL. */
export const returnedTo = (carried: FormDataEntryValue | null): string =>
	reviewHref(reviewLocationFrom(new URLSearchParams(typeof carried === 'string' ? carried : '')));
