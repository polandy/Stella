import { scrollToClear } from '#lib/ui/caret-list.js';
import type { Band } from '#lib/ui/menu.js';

// Measures a textarea's text through a hidden copy, as a textarea tells neither its height nor where its caret is (docs/dev/05 §5.7).

/** What decides how text wraps; `width` is set apart, from the drawn box. */
const COPIED = [
	'paddingTop',
	'paddingRight',
	'paddingBottom',
	'paddingLeft',
	'borderTopWidth',
	'borderRightWidth',
	'borderBottomWidth',
	'borderLeftWidth',
	'fontFamily',
	'fontSize',
	'fontStyle',
	'fontWeight',
	'fontFeatureSettings',
	'fontVariationSettings',
	'letterSpacing',
	'lineHeight',
	'tabSize',
	'wordSpacing'
] as const;

/** What is read of an element in the page. */
interface Box {
	readonly parentElement: Box | null;
	getBoundingClientRect(): Pick<DOMRect, 'top' | 'bottom' | 'width' | 'height'>;
	scrollBy(by: ScrollToOptions): void;
}

/** What is read and set of the textarea. */
interface TextField extends Box {
	readonly value: string;
	readonly rows: number;
	readonly selectionEnd: number;
	readonly style: { height: string };
	scrollTop: number;
	after(copy: HTMLElement): void;
}

/** The window as far as it is used here, for any `Box`. */
interface Styles {
	getComputedStyle(el: Box): Pick<CSSStyleDeclaration, (typeof COPIED)[number] | 'overflowY'>;
}

const styleOf = (el: Box) => {
	const styles: Styles = window;
	return styles.getComputedStyle(el);
};

/** Lays `text` out as the field would and reads from it; the copy is gone before anything is drawn. */
function measured<T>(
	field: TextField,
	text: string,
	read: (copy: HTMLElement, end: HTMLElement) => T
): T {
	const copy = document.createElement('div');
	const style = styleOf(field);
	for (const property of COPIED) copy.style[property] = style[property];
	Object.assign(copy.style, {
		position: 'absolute',
		top: '0',
		left: '0',
		visibility: 'hidden',
		boxSizing: 'border-box',
		borderStyle: 'solid',
		width: `${field.getBoundingClientRect().width}px`,
		whiteSpace: 'pre-wrap',
		overflowWrap: 'break-word'
	});
	const end = document.createElement('span');
	// A mark of no width, so a last empty line has its height too.
	end.textContent = '\u200b';
	copy.append(text, end);
	field.after(copy);
	const result = read(copy, end);
	copy.remove();
	return result;
}

/** Makes the field as tall as its text, never lower than its `rows`. */
export function fitToText(field: TextField): void {
	const heightOf = (text: string) =>
		measured(field, text, (copy) => copy.getBoundingClientRect().height);
	const height = Math.max(heightOf(field.value), heightOf('\n'.repeat(field.rows - 1)));
	field.style.height = `${Math.ceil(height)}px`;
	field.scrollTop = 0;
}

/** The line at `index`, from the field's own top left corner. */
export function caretBox(field: TextField, index: number): Band & { left: number } {
	return measured(field, field.value.slice(0, index), (copy, end) => {
		const [box, line] = [copy.getBoundingClientRect(), end.getBoundingClientRect()];
		return { left: line.left - box.left, top: line.top - box.top, bottom: line.bottom - box.top };
	});
}

/** The nearest box that scrolls `el`, or null where only the document does. */
function scrollerOf(el: Box): Box | null {
	for (let box = el.parentElement; box; box = box.parentElement)
		if (['auto', 'scroll'].includes(styleOf(box).overflowY)) return box;
	return null;
}

/** The part of the screen the field can be read in: above a phone's keyboard and its tab bar. */
export function visibleBand(field: Box): Band {
	const view = window.visualViewport;
	const top = view?.offsetTop ?? 0;
	const bottom = top + (view?.height ?? window.innerHeight);
	const scroller = scrollerOf(field);
	if (!scroller) return { top, bottom };
	const box = scroller.getBoundingClientRect();
	const style = styleOf(scroller);
	return {
		top: Math.max(top, box.top + parseFloat(style.paddingTop)),
		bottom: Math.min(bottom, box.bottom - parseFloat(style.paddingBottom))
	};
}

/** Room kept between the line being written and what covers the page below it. */
const LINE_GAP = 8;

/** Scrolls so the caret's line is not under `bar`, which sticks over the foot of the form. */
export function keepCaretClear(
	field: TextField,
	bar: Pick<Box, 'getBoundingClientRect'> | undefined
): void {
	const band = visibleBand(field);
	const { top } = field.getBoundingClientRect();
	const line = caretBox(field, field.selectionEnd);
	const height = bar?.getBoundingClientRect().height ?? 0;
	scrollerOf(field)?.scrollBy({
		top: scrollToClear(
			{ top: top + line.top, bottom: top + line.bottom },
			{ top: band.top, bottom: band.bottom - height },
			LINE_GAP
		),
		behavior: 'instant'
	});
}
