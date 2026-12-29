// When the stock form asks Stella about a code (docs/dev/02 §2.25.17); the timer and the request are injected.

import type { Scheduler } from '../undo/pending-removals';
import type { CodeAnswer } from './code-form';
import { readProductCode } from './product-code';

/** How long after the last keystroke the code is asked about. */
export const LOOKUP_DELAY_MS = 400;

export interface CodeLookupDeps {
	scheduler: Scheduler;
	fetch(url: string, init: { signal: AbortSignal }): Promise<Response>;
	/** What must be done before the stock may be asked about `code`. */
	before(code: string): Promise<void>;
	report(error: unknown): void;
	/** How long to wait before asking; `LOOKUP_DELAY_MS` if omitted. */
	delayMs?: number;
	/** When a request is given up as `unavailable`; never if omitted. */
	timeoutMs?: number;
}

/** Tells `onAnswer` what Stella says about the typed code, null as soon as that answer no longer holds; `revisesFields` is false where what was suggested for this code stays. */
export function createCodeLookup(
	deps: CodeLookupDeps,
	onAnswer: (answer: CodeAnswer | null, revisesFields: boolean) => void
) {
	/** The question last put; null when it got no answer and is to be put again. */
	let asked: string | null = '';
	let held = '';
	let timer: unknown;
	let request: AbortController | null = null;

	let limit: unknown;

	const cancel = () => {
		deps.scheduler.clearTimeout(timer);
		deps.scheduler.clearTimeout(limit);
		request?.abort();
		request = null;
	};

	function unanswered(error: unknown) {
		deps.report(error);
		asked = null;
		onAnswer({ status: 'unavailable' }, false);
	}

	async function send(code: string, isPrivate: boolean, running: AbortController) {
		const { signal } = running;
		try {
			await deps.before(code);
			if (signal.aborted) return;
			const query = `code=${code}${isPrivate ? '&private=1' : ''}`;
			if (deps.timeoutMs !== undefined) {
				limit = deps.scheduler.setTimeout(() => {
					running.abort();
					unanswered(new Error('The code lookup took too long'));
				}, deps.timeoutMs);
			}
			const response = await deps.fetch(`/api/stock/lookup?${query}`, { signal });
			if (!response.ok) throw new Error(`The code lookup answered ${response.status}`);
			const answer: CodeAnswer = await response.json();
			if (signal.aborted) return;
			deps.scheduler.clearTimeout(limit);
			onAnswer(answer, true);
		} catch (error) {
			if (signal.aborted) return;
			deps.scheduler.clearTimeout(limit);
			unanswered(error);
		}
	}

	return {
		ask(input: { text: string; isPrivate: boolean; online: boolean }): void {
			const reading = readProductCode(input.text);
			const code = reading.ok ? reading.code : '';
			const key = code && `${code} ${input.isPrivate}`;
			// An answer already in outlasts the connection.
			if (key === asked) return;
			const newCode = code !== held;
			held = code;
			asked = code && !input.online ? null : key;
			cancel();
			onAnswer(null, newCode);
			if (!code || !input.online) return;
			const running = (request = new AbortController());
			timer = deps.scheduler.setTimeout(
				() => void send(code, input.isPrivate, running),
				deps.delayMs ?? LOOKUP_DELAY_MS
			);
		},
		stop(): void {
			asked = '';
			held = '';
			cancel();
		}
	};
}

/** Whether a box with `code` is on its way out: a raise would add to it and go with it. */
export function removalHolds(
	items: readonly { id: string; ean: string | null }[],
	code: string,
	isLeaving: (id: string) => boolean
): boolean {
	return items.some((item) => item.ean === code && isLeaving(item.id));
}
