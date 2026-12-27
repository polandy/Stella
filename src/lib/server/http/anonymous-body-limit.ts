import { LOGIN_PATH } from '../../forms/session-ended';
import { ACTION_HEADER } from '../../undo/submit-action';

// adapter-node has one `BODY_SIZE_LIMIT` for every route; a request without a session gets this far smaller one (docs/dev/07 §7.4).

export const ANONYMOUS_BODY_LIMIT_BYTES = 64 * 1024;

export type BodyVerdict = 'ok' | 'too-large' | 'length-required';

/** Judges a request by its declared length; a body-carrying one with no length cannot be judged, so it is refused rather than streamed in. */
export function judgeAnonymousBody(request: {
	method: string;
	contentLength: string | null;
	chunked: boolean;
}): BodyVerdict {
	if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS') {
		return 'ok';
	}
	if (request.contentLength === null) return request.chunked ? 'length-required' : 'ok';
	const length = Number(request.contentLength);
	if (!Number.isInteger(length) || length < 0) return 'length-required';
	return length > ANONYMOUS_BODY_LIMIT_BYTES ? 'too-large' : 'ok';
}

/** The refusal for a request that carries no session and an unacceptable body, or null when it may go on; a signed-in request (cookie or bearer) is never held to the small cap. */
export function anonymousBodyRefusal(signedIn: boolean, request: Request): Response | null {
	if (signedIn) return null;
	const verdict = judgeAnonymousBody({
		method: request.method,
		contentLength: request.headers.get('content-length'),
		chunked: request.headers.has('transfer-encoding')
	});
	if (verdict === 'ok') return null;
	if (verdict === 'length-required') return new Response(null, { status: 411 });
	// An enhanced form takes a 413 for an error page and drops its text; the body stays unread.
	if (request.headers.has(ACTION_HEADER)) {
		return Response.json({ type: 'redirect', status: 302, location: LOGIN_PATH });
	}
	return new Response(null, { status: 413 });
}
