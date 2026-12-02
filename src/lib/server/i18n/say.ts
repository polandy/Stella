import {
	createTranslator,
	type MessageKey,
	type MessageParams,
	type Translate
} from '#lib/i18n/translate.js';

// A route's reply in the request's language (docs/dev/02 §2.19): every action, endpoint and `error()` renders through here, never a translator of its own.

/** One message, in the reader's language. */
export function say<K extends MessageKey>(
	locals: Pick<App.Locals, 'locale'>,
	key: K,
	...params: MessageParams<K>
): string {
	return createTranslator(locals.locale)(key, ...params);
}

/** For a message a domain error already carries as a `Phrase`. */
export function translator(locals: App.Locals): Translate {
	return createTranslator(locals.locale);
}
