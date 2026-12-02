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
