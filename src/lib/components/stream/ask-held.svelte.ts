import { Asker } from './ask.svelte.js';

/** What *Ask* holds, kept by the page so it outlives the composer's remount at 48rem (docs/dev/02 §2.22.1). */
export class AskHeld {
	/** A question the field has yet to take; the composer empties it once the field says it. */
	question = $state('');
	asker = $state.raw(new Asker());

	/** A question from the command palette or a link: it fills the field and is asked at once, without the reading. */
	take(question: string): void {
		this.question = question;
		void this.asker.run(question);
	}

	/** Back to nothing asked. */
	reset(): void {
		this.asker.cancel();
		this.question = '';
		this.asker = new Asker();
	}

	/** Whether there is anything a member would miss. */
	get holdsSomething(): boolean {
		return this.question !== '' || this.asker.reading || this.asker.answer !== null;
	}
}
