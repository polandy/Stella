import { signToType, type CaretPage } from './caret';

/** The browser's page, for measuring a textarea's text (`caret.ts`). */
export const browserPage: CaretPage<HTMLElement> = {
	create: (tag) => document.createElement(tag),
	styleOf: (el) => getComputedStyle(el),
	view: () => window
};

/** Types `sign` at the cursor of `field`, never over a selection; false where it was just typed. */
export function typeSignInto(field: HTMLTextAreaElement, sign: '@' | '#'): boolean {
	field.focus({ preventScroll: true });
	const at = field.selectionEnd;
	field.setSelectionRange(at, at);
	const typed = signToType(field.value, at, sign);
	// The one way to type that the field's own undo knows.
	if (typed) document.execCommand('insertText', false, typed);
	return typed !== '';
}
