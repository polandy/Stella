import { Asker } from './ask.svelte.js';

/** What *Ask* holds, kept by the page so it outlives the composer's remount at 48rem (docs/dev/02 §2.22.1). */
export class AskHeld {
	chosen = $state<'moment' | 'ask'>('moment');
	question = $state('');
	asker = $state.raw(new Asker());

	/** A question from the command palette: opens *Ask* and asks it. */
	take(question: string): void {
		this.chosen = 'ask';
		this.question = question;
		void this.asker.run(question);
	}

	/** Back to an empty *Moment* tab. */
	reset(): void {
		this.chosen = 'moment';
		this.question = '';
		this.asker = new Asker();
	}

	/** Whether there is anything a member would miss. */
	get holdsSomething(): boolean {
		return this.question.trim() !== '' || this.asker.answer !== null;
	}
}
