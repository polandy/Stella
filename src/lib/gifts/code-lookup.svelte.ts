// untested: browser wiring of code-lookup.ts; e2e/gift-stock-code.spec.ts drives it
import type { CodeAnswer } from './code-form';
import { createCodeLookup } from './code-lookup';

export class CodeLookup {
	text = $state('');
	isPrivate = $state(false);
	online = $state(true);
	answer = $state.raw<CodeAnswer | null>(null);
	#lookup: ReturnType<typeof createCodeLookup>;

	constructor(before: (code: string) => Promise<void>, onAnswer: (a: CodeAnswer | null) => void) {
		this.#lookup = createCodeLookup(
			{
				scheduler: globalThis,
				fetch: (url, init) => fetch(url, init),
				before,
				report: (error) => console.error('Could not look the code up:', error)
			},
			(answer, newCode) => {
				this.answer = answer;
				// What was suggested for this code stays, also what the member left out of it.
				if (answer !== null || newCode) onAnswer(answer);
			}
		);
	}

	/** A form opened on an item with the code `text`; only a new item is looked up. */
	reset(text: string, isPrivate: boolean): void {
		this.#lookup.stop();
		this.text = text;
		this.isPrivate = isPrivate;
		this.online = navigator.onLine;
		this.answer = null;
	}

	ask(): void {
		this.online = navigator.onLine;
		this.#lookup.ask({ text: this.text, isPrivate: this.isPrivate, online: this.online });
	}

	stop(): void {
		this.#lookup.stop();
	}
}
