import { scrollToClear } from '#lib/ui/caret-list.js';
import type { Band } from '#lib/ui/menu.js';

// Measures a textarea's text through a hidden copy, as a textarea tells neither its height nor where its caret is (docs/dev/05 §5.7).

/** What decides how text wraps; `width` is set apart, from the drawn box. */
const COPIED = [
	'padding-top',
	'padding-right',
	'padding-bottom',
	'padding-left',
	'border-top-width',
	'border-right-width',
	'border-bottom-width',
	'border-left-width',
	'font-family',
	'font-size',
	'font-style',
	'font-weight',
	'font-feature-settings',
	'font-variation-settings',
	'letter-spacing',
	'line-height',
	'tab-size',
	'word-spacing'
];

/** What takes the copy out of sight and wraps it as a textarea does. */
const COPY_STYLE = {
	position: 'absolute',
	top: '0',
	left: '0',
	visibility: 'hidden',
	'box-sizing': 'border-box',
	'border-style': 'solid',
	'white-space': 'pre-wrap',
	'overflow-wrap': 'break-word'
};

/** An element as far as it is used here; `E` is the page's own kind. Functions are properties, so their parameters are checked strictly. */
export interface PageElement<E> {
	readonly parentElement: E | null;
	readonly style: { height: string; setProperty: (name: string, value: string) => void };
	getBoundingClientRect: () => Pick<DOMRect, 'left' | 'top' | 'bottom' | 'width' | 'height'>;
	scrollBy: (by: ScrollToOptions) => void;
	append: (...nodes: (string | E)[]) => void;
	after: (next: E) => void;
	remove: () => void;
}

/** The page the field stands in: the browser's (`caret-page.svelte.ts`), or a test's. */
export interface CaretPage<E> {
	create: (tag: 'div' | 'span') => E;
	styleOf: (el: E) => { getPropertyValue: (name: string) => string };
	view: () => {
		innerHeight: number;
		visualViewport: { offsetTop: number; height: number } | null;
	};
}

/** The textarea: an element with its text. */
type TextField<E> = E & {
	readonly value: string;
	readonly rows: number;
	readonly selectionEnd: number;
	scrollTop: number;
};

/** Lays `text` out as the field would and reads from it; the copy is gone before anything is drawn. */
function measured<E extends PageElement<E>, T>(
	field: E,
	page: CaretPage<E>,
	text: string,
	read: (copy: E, end: E) => T
): T {
	const copy = page.create('div');
	const style = page.styleOf(field);
	for (const name of COPIED) copy.style.setProperty(name, style.getPropertyValue(name));
	for (const [name, value] of Object.entries(COPY_STYLE)) copy.style.setProperty(name, value);
	copy.style.setProperty('width', `${field.getBoundingClientRect().width}px`);
	const end = page.create('span');
	// A mark of no width, so a last empty line has its height too.
	end.append('\u200b');
	copy.append(text, end);
	field.after(copy);
	const result = read(copy, end);
	copy.remove();
	return result;
}

/** Makes the field as tall as its text, never lower than its `rows`. */
export function fitToText<E extends PageElement<E>>(
	field: TextField<NoInfer<E>>,
	page: CaretPage<E>
): void {
	const heightOf = (text: string) =>
		measured(field, page, text, (copy) => copy.getBoundingClientRect().height);
	const height = Math.max(heightOf(field.value), heightOf('\n'.repeat(field.rows - 1)));
	field.style.height = `${Math.ceil(height)}px`;
	field.scrollTop = 0;
}

/** The line at `index`, from the field's own top left corner. */
export function caretBox<E extends PageElement<E>>(
	field: TextField<NoInfer<E>>,
	index: number,
	page: CaretPage<E>
): Band & { left: number } {
	return measured(field, page, field.value.slice(0, index), (copy, end) => {
		const [box, line] = [copy.getBoundingClientRect(), end.getBoundingClientRect()];
		return { left: line.left - box.left, top: line.top - box.top, bottom: line.bottom - box.top };
	});
}

/** The nearest box that scrolls `el`, or null where only the document does. */
function scrollerOf<E extends PageElement<E>>(el: E, page: CaretPage<E>): E | null {
	for (let box = el.parentElement; box; box = box.parentElement)
		if (['auto', 'scroll'].includes(page.styleOf(box).getPropertyValue('overflow-y'))) return box;
	return null;
}

/** The part of the screen the field can be read in: above a phone's keyboard and its tab bar. */
export function visibleBand<E extends PageElement<E>>(field: NoInfer<E>, page: CaretPage<E>): Band {
	const { innerHeight, visualViewport } = page.view();
	const top = visualViewport?.offsetTop ?? 0;
	const bottom = top + (visualViewport?.height ?? innerHeight);
	const scroller = scrollerOf<E>(field, page);
	if (!scroller) return { top, bottom };
	const box = scroller.getBoundingClientRect();
	const style = page.styleOf(scroller);
	return {
		top: Math.max(top, box.top + parseFloat(style.getPropertyValue('padding-top'))),
		bottom: Math.min(bottom, box.bottom - parseFloat(style.getPropertyValue('padding-bottom')))
	};
}

/** Room kept between the line being written and what covers the page below it. */
const LINE_GAP = 8;

/** Scrolls so the caret's line is not under `bar`, which sticks over the foot of the form, nor under `head`, which sticks over its top. */
export function keepCaretClear<E extends PageElement<E>>(
	field: TextField<NoInfer<E>>,
	bar: { getBoundingClientRect: () => { height: number } } | undefined,
	page: CaretPage<E>,
	head?: { getBoundingClientRect: () => { height: number } }
): void {
	const band = visibleBand(field, page);
	const { top } = field.getBoundingClientRect();
	const line = caretBox(field, field.selectionEnd, page);
	const height = bar?.getBoundingClientRect().height ?? 0;
	scrollerOf<E>(field, page)?.scrollBy({
		top: scrollToClear(
			{ top: top + line.top, bottom: top + line.bottom },
			{ top: band.top + (head?.getBoundingClientRect().height ?? 0), bottom: band.bottom - height },
			LINE_GAP
		),
		behavior: 'instant'
	});
}

/** Scrolls so `block` shows whole above `bar` and below `head`, which sticks over the top, or from its start where it is taller than the room. */
export function keepHeadClear<E extends PageElement<E>>(
	block: NoInfer<E>,
	bar: { getBoundingClientRect: () => { height: number } } | undefined,
	page: CaretPage<E>,
	head?: { getBoundingClientRect: () => { height: number } }
): void {
	const band = visibleBand<E>(block, page);
	const covered = head?.getBoundingClientRect().height ?? 0;
	const clear = {
		top: band.top + covered,
		bottom: band.bottom - (bar?.getBoundingClientRect().height ?? 0)
	};
	const { top, bottom } = block.getBoundingClientRect();
	const room = clear.bottom - clear.top - 2 * LINE_GAP;
	scrollerOf<E>(block, page)?.scrollBy({
		top: scrollToClear({ top, bottom: Math.min(bottom, top + room) }, clear, LINE_GAP),
		behavior: 'instant'
	});
}

/** What to type at the caret so that `sign` opens its list: a space first after a word, nothing where it was just typed. */
export function signToType(text: string, caret: number, sign: '@' | '#'): string {
	const before = text.slice(0, caret);
	const opensHere = (written: string) => /(?:^|[\s([{])$/u.test(written);
	if (before.endsWith(sign) && opensHere(before.slice(0, -1))) return '';
	return opensHere(before) ? sign : ` ${sign}`;
}
