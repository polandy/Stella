// The stock form's request to rewrite a description (docs/dev/02 §2.28.17); the request and the result reader are injected.

import { ACTION_HEADER } from '../undo/submit-action';
import type { UniformAnswer } from './uniform-form';

/** As much of a form action's answer as is read here. */
export interface UniformActionResult {
	type: string;
	status?: number;
	data?: Record<string, unknown>;
}

export interface UniformCallDeps {
	fetch(
		url: string,
		init: {
			method: 'POST';
			body: FormData;
			headers: Record<string, string>;
			signal: AbortSignal;
		}
	): Promise<Response>;
	/** Reads a form action's answer, SvelteKit's `deserialize`. */
	read(text: string): UniformActionResult;
}

const FAILED: Record<number, UniformAnswer> = {
	502: { status: 'unusable' },
	504: { status: 'slow' }
};
const UNREACHABLE: UniformAnswer = { status: 'unreachable' };
/** The action's status for a request the browser gave up. */
const GIVEN_UP = 499;

/** What the call came back with; null when it was given up, which the form's state already knows. */
export async function postUniform(
	deps: UniformCallDeps,
	text: string,
	signal: AbortSignal
): Promise<UniformAnswer | null> {
	const body = new FormData();
	body.set('text', text);
	try {
		const response = await deps.fetch('/gifts/stock?/uniform', {
			method: 'POST',
			body,
			headers: { [ACTION_HEADER]: 'true' },
			signal
		});
		const result = deps.read(await response.text());
		if (signal.aborted) return null;
		if (result.type === 'failure') {
			return result.status === GIVEN_UP ? null : (FAILED[result.status ?? 0] ?? UNREACHABLE);
		}
		const rewritten = result.type === 'success' ? result.data?.uniform : undefined;
		return typeof rewritten === 'string' ? { status: 'ok', text: rewritten } : UNREACHABLE;
	} catch {
		return signal.aborted ? null : UNREACHABLE;
	}
}
