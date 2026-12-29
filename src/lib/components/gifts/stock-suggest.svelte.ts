import { deserialize } from '$app/forms';
import {
	postStockSuggest,
	type SuggestAbout,
	type SuggestState
} from '#lib/gifts/stock-suggest.js';
import { WaitClock } from '#lib/components/stream/sort-it-out.svelte.js';

/** One open section's question to the assistant (docs/dev/02 §2.28.18); closing it forgets the answer. */
export class StockSuggester {
	state = $state.raw<SuggestState>({ phase: 'idle' });
	#abort: AbortController | null = null;
	#clock = new WaitClock();

	get elapsed(): number {
		return this.#clock.elapsed;
	}

	async ask(about: SuggestAbout): Promise<void> {
		this.close();
		const abort = new AbortController();
		this.#abort = abort;
		this.state = { phase: 'reading' };
		this.#clock.start();
		const answer = await postStockSuggest(
			{ fetch: (url, init) => fetch(url, init), read: deserialize },
			about,
			abort.signal
		);
		if (this.#abort !== abort) return;
		this.#clock.stop();
		this.state = answer;
	}

	/** Gives a running request up and forgets what was answered. */
	close(): void {
		this.#abort?.abort();
		this.#abort = null;
		this.#clock.stop();
		this.state = { phase: 'idle' };
	}
}
