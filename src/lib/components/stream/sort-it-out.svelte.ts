import { OneAsk } from '#lib/assistant/one-ask.js';
import type { MomentWritten, RemovalOutcome } from '#lib/stream/composer-state.js';
import { reviewOf, type Review } from '#lib/assistant/review.js';
import { routeOf, type Route } from '#lib/assistant/route.js';
import { deviceClock } from '#lib/dates/device-clock.svelte.js';
import { removalOf, setAnswerOf } from '#lib/stream/composer-reading.js';
import { type SetAnswer, type SetItems } from '#lib/stream/composer-send.js';
import { postAction } from '#lib/undo/undo-change-set.svelte.js';
import { postSortItOut } from './sort-it-out-post';

/** A broken round trip is an answer too: the same set can be sent again. */
export async function postChangeSet(id: string, items: SetItems): Promise<SetAnswer> {
	try {
		const [only] = items;
		// These two go into no set (docs/dev/02 §2.28.15).
		if (only?.command.type === 'contact.remove' || only?.command.type === 'contact.merge')
			return setAnswerOf(
				await postAction('/?/applyAlone', { id, command: JSON.stringify(only.command) })
			);
		return setAnswerOf(await postAction('/?/applyChangeSet', { id, items: JSON.stringify(items) }));
	} catch {
		return { status: 'failed', reason: null };
	}
}

/** The journal page's removal, sent at once and only for what the save wrote. */
export async function postRemoveMoment(
	entryId: string,
	contactId: string,
	written: MomentWritten
): Promise<RemovalOutcome> {
	try {
		const fields = { id: entryId, written: JSON.stringify(written) };
		return removalOf(await postAction(`/contacts/${contactId}/journal?/delete`, fields));
	} catch {
		return 'failed';
	}
}

/** The status line's elapsed time moves on once a second. */
const TICK_MS = 1000;

/** How long the current wait has run, for the status line. */
export class WaitClock {
	#startedAt = 0;
	#now = $state(0);
	#ticker: ReturnType<typeof setInterval> | undefined;

	get elapsed(): number {
		return this.#now - this.#startedAt;
	}

	start(): void {
		this.stop();
		this.#startedAt = deviceClock.now();
		this.#now = this.#startedAt;
		this.#ticker = setInterval(() => (this.#now = deviceClock.now()), TICK_MS);
	}

	stop(): void {
		clearInterval(this.#ticker);
		this.#ticker = undefined;
	}
}

// The review stays the member's until the moment is saved; a newer one replaces it only once answered, one request at a time, and Cancel drops the wait (docs/dev/02 §2.28.1).
export class Sorter {
	reading = $state(false);
	review: Review | null = $state.raw(null);
	/** Why the last try failed, in the server's words, or `''` when it said none. */
	error: string | null = $state(null);
	/** On a phone: the sheet shows the proposals rather than the field. */
	onSuggestions = $state(false);

	#clock = new WaitClock();
	#ask = new OneAsk();

	/** Starts from the suggestions of a composer reopened on *Back*, if there is one. */
	constructor(left: { review: Review | null; onSuggestions: boolean } | null = null) {
		this.review = left?.review ?? null;
		this.onSuggestions = left?.onSuggestions ?? false;
	}

	/** How long the current wait has run, for the status line. */
	get elapsed(): number {
		return this.#clock.elapsed;
	}

	/** Sends `text` once; while an answer is awaited a second call does nothing. Resolves to where the reading sends it, or null when nothing came. */
	async run(text: string, named: readonly string[], stepped: boolean): Promise<Route | null> {
		const pending = this.#ask.ask((signal) => postSortItOut(text, named, signal));
		if (!pending) return null;
		this.#start();
		this.error = null;
		const outcome = await pending;
		if (outcome === undefined) return null;
		this.#stop();
		if (outcome.kind === 'cancelled') return null;
		if (outcome.kind === 'failed') {
			this.error = outcome.message ?? '';
			return null;
		}
		const route = routeOf(outcome.sorted);
		// A question leaves the review as it was: Ask answers instead.
		if (route === 'ask') return route;
		this.review = reviewOf(outcome.sorted, text);
		this.onSuggestions = stepped;
		return route;
	}

	/** Stops waiting: the request is aborted, the text stays, nothing is said. */
	cancel(): void {
		this.#ask.cancel();
		this.#stop();
	}

	/** Back to no reading, after a save or when the text is asked instead: any wait is cancelled and its answer dropped. */
	reset(): void {
		this.cancel();
		this.review = null;
		this.error = null;
		this.onSuggestions = false;
	}

	#start(): void {
		this.reading = true;
		this.#clock.start();
	}

	#stop(): void {
		this.reading = false;
		this.#clock.stop();
	}
}
