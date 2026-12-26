import type { LogFields } from '../log/logger';

// The fields of one access-log line per request (docs/dev/07 §7.4); the query string is left out, as it can carry a search term, and a calendar, invitation or Immich media token in the path is masked.

const CALENDAR_PATH = /^\/cal\/[^/]+\.ics$/;
const TOKEN_PREFIX = /^\/(invite|media\/immich)\/[^/]+/;

/** The path as a log line may show it: a secret link's token is masked. */
export const loggedPath = (pathname: string) =>
	CALENDAR_PATH.test(pathname) ? '/cal/***.ics' : pathname.replace(TOKEN_PREFIX, '/$1/***');

interface FinishedRequest {
	requestId: string;
	method: string;
	url: string;
	status: number;
	durationMs: number;
}

export function accessLogFields(request: FinishedRequest): LogFields {
	return {
		requestId: request.requestId,
		method: request.method,
		path: loggedPath(new URL(request.url).pathname),
		status: request.status,
		durationMs: Math.round(request.durationMs * 10) / 10
	};
}
