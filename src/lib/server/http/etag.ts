// A hash of exactly what this member was sent (docs/dev/04 ADR-074), so whatever changed a page changed its bytes and no table list must be kept in step.

const DATA_SUFFIX = '/__data.json';

/** A strong tag of `body`, quoted as HTTP expects. */
export function etagOf(body: Uint8Array): string {
	return `"${Bun.hash(body).toString(36)}"`;
}

/** Whether `If-None-Match` names `etag`: the device already holds exactly this. */
export function isUnchanged(ifNoneMatch: string | null, etag: string): boolean {
	if (!ifNoneMatch) return false;
	// Weak comparison (RFC 9110 §13.1.2): a `W/` prefix does not make a different tag.
	return ifNoneMatch.split(',').some((candidate) => candidate.trim().replace(/^W\//, '') === etag);
}

/** A page's data answered whole; streamed data has no whole body to hash, and an error is not worth keeping. */
export function wantsEtag(answer: {
	method: string;
	pathname: string;
	status: number;
	contentType: string | null;
}): boolean {
	return (
		answer.method === 'GET' &&
		answer.pathname.endsWith(DATA_SUFFIX) &&
		answer.status === 200 &&
		(answer.contentType ?? '').startsWith('application/json')
	);
}
