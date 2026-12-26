import type { LogFields } from '../log/logger';
import { CommandFailedError } from '../domain/commands/dispatch';
import { loggedPath } from './access-log';

// `handleError` in `hooks.server.ts`, pure (docs/dev/04 §4.4): logged once under the request's id, which the member sees instead of the error.

/** A token a proxy may hand us: short, and nothing that could start a new log line. */
const REQUEST_ID = /^[A-Za-z0-9._:-]{1,128}$/;

/** A reverse proxy's `X-Request-Id` so the logs agree, or a fresh one; anything but a plain token is replaced, never copied into the log. */
export function requestIdFrom(header: string | null, generate: () => string): string {
	return header && REQUEST_ID.test(header) ? header : generate();
}

/** Whether a status is ours to log: a page that was not there is not a failure. */
export function isUnexpected(status: number): boolean {
	return status >= 500;
}

/** How SvelteKit 3 labels an error it hands to `handleError`. */
export type CaughtKind = 'app' | 'framework' | 'validation' | 'unknown';

/** Whether a caught error is ours to log: an `error(…)` or a validation answer was planned. */
export function isUnplanned(kind: CaughtKind, status: number): boolean {
	return (kind === 'framework' || kind === 'unknown') && isUnexpected(status);
}

interface FailedRequest {
	requestId: string;
	status: number;
	method: string;
	path: string;
	error: unknown;
}

/** The fields of the log line; the error itself, with its stack and cause, is logged beside it. */
export function unexpectedErrorFields(failed: FailedRequest): LogFields {
	const fields: LogFields = {
		requestId: failed.requestId,
		status: failed.status,
		method: failed.method,
		path: loggedPath(failed.path)
	};
	if (failed.error instanceof CommandFailedError) {
		fields.command = failed.error.commandType;
		fields.commandId = failed.error.commandId;
	}
	return fields;
}
