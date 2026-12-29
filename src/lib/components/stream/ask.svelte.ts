import type { AskAnswer } from '#lib/assistant/ask-answer.js';
import { postAsk } from './ask-post';
import { WaitClock } from '#lib/assistant/wait-clock.svelte.js';

// Nothing outlives the page; a newer answer replaces the old only once answered, so a failed retry keeps it (docs/dev/02 §2.28.8).
export class Asker {
	reading = $state(false);
	answer: AskAnswer | null = $state.raw(null);
	/** Why the last try failed, in the server's words, or `''` when it said none. */
	error: string | null = $state(null);
	/** Counts the questions asked and closed, so an answer that comes back too late is dropped. */
	#latest = 0;
	#abort: AbortController | null = null;
	#clock = new WaitClock();

	/** How long Ask has waited; the line starts afresh with each question. */
	get elapsed(): number {
		return this.#clock.elapsed;
	}

	/** A question asked while another is read (from the palette) takes over; the older answer is dropped. */
	async run(question: string): Promise<void> {
		if (!question.trim()) return;
		this.#abort?.abort();
		const mine = ++this.#latest;
		const abort = new AbortController();
		this.#abort = abort;
		this.reading = true;
		this.error = null;
		this.#clock.start();
		const outcome = await postAsk(question, abort.signal);
		if (mine !== this.#latest) return;
		this.reading = false;
		this.#clock.stop();
		if (outcome.kind === 'failed') {
			this.error = outcome.message ?? '';
			return;
		}
		this.answer = outcome.answer;
	}

	/** Stops waiting: the request is aborted, an answer already shown stays, nothing is said. */
	cancel(): void {
		this.#latest++;
		this.#abort?.abort();
		this.reading = false;
		this.#clock.stop();
	}

	close(): void {
		this.cancel();
		this.answer = null;
		this.error = null;
	}
}
