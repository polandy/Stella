import { DEFAULT_LOCALE } from './locales';
import { createTranslator, type MessageKey, type MessageParams, type Translate } from './translate';

// Domain errors are raised before anyone knows the reader, so they carry the message and its values as a closure over a translator.

/** A message plus its values, waiting for a language. */
export type Phrase = (t: Translate) => string;

/** `phrase('errors.date.noSuchDay', { day })` — the key and its values, checked as usual. */
export function phrase<K extends MessageKey>(key: K, ...params: MessageParams<K>): Phrase {
	return (t) => t(key, ...params);
}

/** The English rendering, for `Error.message`, logs and stack traces. */
export function inEnglish(value: Phrase): string {
	return value(createTranslator(DEFAULT_LOCALE));
}
