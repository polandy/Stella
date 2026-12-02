import type { AskAnswer } from '#lib/assistant/ask-answer.js';
import { postAsk } from './ask-post';

/*
 * *Ask* in the composer (docs/dev/02 §2.28.8): asking, and the answer that came back. Nothing is
 * kept past the page: a newer question replaces the answer once answered, so a failed retry
 * keeps the old one, and closing it forgets it.
 */
export class Asker {
	reading = $state(false);
	answer: AskAnswer | null = $state.raw(null);
	/** Why the last try failed, in the server's words, or `''` when it said none. */
	error: string | null = $state(null);
	/** Counts the questions asked and closed, so an answer that comes back too late is dropped. */
	#latest = 0;

	/** A question asked while another is read (from the palette) takes over; the older answer is dropped. */
	async run(question: string): Promise<void> {
		if (!question.trim()) return;
		const mine = ++this.#latest;
		this.reading = true;
		this.error = null;
		const outcome = await postAsk(question);
		if (mine !== this.#latest) return;
		this.reading = false;
		if (outcome.kind === 'failed') {
			this.error = outcome.message ?? '';
			return;
		}
		this.answer = outcome.answer;
	}

	close(): void {
		this.#latest++;
		this.reading = false;
		this.answer = null;
		this.error = null;
	}
}
