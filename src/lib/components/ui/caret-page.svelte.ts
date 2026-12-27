import type { CaretPage } from './caret';

/** The browser's page, for measuring a textarea's text (`caret.ts`). */
export const browserPage: CaretPage<HTMLElement> = {
	create: (tag) => document.createElement(tag),
	styleOf: (el) => getComputedStyle(el),
	view: () => window
};
