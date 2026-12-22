import { OneAsk } from '#lib/assistant/one-ask.js';
import { reviewOf, type Review } from '#lib/assistant/review.js';
import { sortWaiting, type SortWaiting } from '#lib/assistant/waiting.js';
import { deviceClock } from '#lib/dates/device-clock.svelte.js';
import { postSortItOut } from './sort-it-out-post';

/** The status line's seconds move on once a second. */
const TICK_MS = 1000;

// The review stays the member's until the moment is saved; a newer one replaces it only once answered, one request at a time, and Cancel drops the wait (docs/dev/02 §2.28.1).
export class Sorter {
	reading = $state(false);
	review: Review | null = $state.raw(null);
	/** Why the last try failed, in the server's words, or `''` when it said none. */
	error: string | null = $state(null);
	/** On a phone: the sheet shows the proposals rather than the field. */
	onSuggestions = $state(false);

	#startedAt = 0;
	#now = $state(0);
	#ticker: ReturnType<typeof setInterval> | undefined;
	#ask = new OneAsk();

	/** Starts from the suggestions of a composer reopened on *Back*, if there is one. */
	constructor(left: { review: Review | null; onSuggestions: boolean } | null = null) {
		this.review = left?.review ?? null;
		this.onSuggestions = left?.onSuggestions ?? false;
	}

	/** How long the current wait has run, for the status line. */
	readonly waiting: SortWaiting = $derived(sortWaiting(this.#now - this.#startedAt));

	/** Sends `text` once; while an answer is awaited a second call does nothing. */
	async run(text: string, named: readonly string[], stepped: boolean): Promise<void> {
		const pending = this.#ask.ask((signal) => postSortItOut(text, named, signal));
		if (!pending) return;
		this.#start();
		this.error = null;
		const outcome = await pending;
		if (outcome === undefined) return;
		this.#stop();
		if (outcome.kind === 'cancelled') return;
		if (outcome.kind === 'failed') {
			this.error = outcome.message ?? '';
			return;
		}
		this.review = reviewOf(outcome.sorted, text);
		this.onSuggestions = stepped;
	}

	/** Stops waiting: the request is aborted, the text stays, nothing is said. */
	cancel(): void {
		this.#ask.cancel();
		this.#stop();
	}

	/** Back to a fresh composer after a save: any wait is cancelled and its answer dropped. */
	reset(): void {
		this.cancel();
		this.review = null;
		this.error = null;
		this.onSuggestions = false;
	}

	#start(): void {
		this.reading = true;
		this.#startedAt = deviceClock.now();
		this.#now = this.#startedAt;
		this.#ticker = setInterval(() => (this.#now = deviceClock.now()), TICK_MS);
	}

	#stop(): void {
		this.reading = false;
		clearInterval(this.#ticker);
		this.#ticker = undefined;
	}
}
