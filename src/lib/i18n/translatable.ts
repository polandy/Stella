import { inEnglish, type Phrase } from './phrase';

// `Error.message` stays English for logs; relative import because the domain imports this without SvelteKit aliases (docs/dev/08 §8.3).

export class TranslatableError extends Error {
	constructor(
		/** The message, waiting for the reader's language. */
		readonly phrase: Phrase,
		name: string
	) {
		super(inEnglish(phrase));
		this.name = name;
	}
}
