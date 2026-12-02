import { hasMessage, type Translate } from '#lib/i18n/translate.js';

// Translated by name with the stored value as fallback, so an older or future kind still reads as itself.

/** What a circle's kind is called in the viewer's language. */
export function circleKindLabel(t: Translate, kind: string): string {
	const key = `circles.kind.${kind}`;
	return hasMessage(key) ? t(key) : kind;
}
