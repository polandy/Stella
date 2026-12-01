import { reviewOf, type Review } from '#lib/assistant/review.js';
import { postSortItOut } from './sort-it-out-post';

/*
 * *Sort it out* in the composer (docs/dev/02 §2.28.1): asking, the review that came back, and on
 * a phone which of the sheet's two steps shows. The review stays the member's until the moment
 * is saved; a newer question replaces it only once answered, so a failed retry keeps the old one.
 */
export class Sorter {
	reading = $state(false);
	review: Review | null = $state.raw(null);
	/** Why the last try failed, in the server's words, or `''` when it said none. */
	error: string | null = $state(null);
	/** On a phone: the sheet shows the proposals rather than the field. */
	onSuggestions = $state(false);

	async run(text: string, named: readonly string[], stepped: boolean): Promise<void> {
		this.reading = true;
		this.error = null;
		const outcome = await postSortItOut(text, named);
		this.reading = false;
		if (outcome.kind === 'failed') {
			this.error = outcome.message ?? '';
			return;
		}
		this.review = reviewOf(outcome.sorted, text);
		this.onSuggestions = stepped;
	}

	reset(): void {
		this.review = null;
		this.error = null;
		this.onSuggestions = false;
	}
}
