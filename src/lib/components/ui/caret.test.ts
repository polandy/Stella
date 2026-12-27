import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { caretBox, fitToText, keepCaretClear, visibleBand } from './caret';

// A fake layout stands in for the browser's: every line is 20 px high, every character 10 px wide.

const LINE = 20;
const CHAR = 10;
const FIELD_LEFT = 30;
const FIELD_TOP = 100;

interface FakeBox {
	parentElement: FakeBox | null;
	style: { overflowY: string; paddingTop: string; paddingBottom: string };
	scrolled: ScrollToOptions[];
	getBoundingClientRect(): { top: number; bottom: number; width: number; height: number };
	scrollBy(by: ScrollToOptions): void;
}

function box(
	overflowY: string,
	rect: { top: number; bottom: number },
	parentElement: FakeBox | null = null
): FakeBox {
	const scrolled: ScrollToOptions[] = [];
	return {
		parentElement,
		style: { overflowY, paddingTop: '10px', paddingBottom: '50px' },
		scrolled,
		getBoundingClientRect: () => ({ ...rect, width: 300, height: rect.bottom - rect.top }),
		scrollBy: (by) => void scrolled.push(by)
	};
}

/** The hidden copies in the page now, and every one there ever was. */
let copies: object[] = [];
let made: HTMLElement[] = [];

class FakeCopy {
	style: Record<string, string> = {};
	textContent = '';
	#text = '';
	append(text: string, end: FakeCopy): void {
		this.#text = text;
		end.getBoundingClientRect = () => {
			const lines = text.split('\n');
			const top = FIELD_TOP + (lines.length - 1) * LINE;
			const left = FIELD_LEFT + lines[lines.length - 1]!.length * CHAR;
			return { left, top, bottom: top + LINE, height: LINE };
		};
	}
	getBoundingClientRect(): { left: number; top: number; bottom: number; height: number } {
		const height = this.#text.split('\n').length * LINE + 0.4;
		return { left: FIELD_LEFT, top: FIELD_TOP, bottom: FIELD_TOP + height, height };
	}
	remove(): void {
		copies = copies.filter((copy) => copy !== this);
	}
}

interface FieldOptions {
	rows?: number;
	parent?: FakeBox | null;
	caret?: number;
}

function field(value: string, { rows = 1, parent = null, caret = 0 }: FieldOptions = {}) {
	return {
		value,
		rows,
		selectionEnd: caret,
		scrollTop: 7,
		parentElement: parent,
		style: { height: '', fontSize: '17px' },
		getBoundingClientRect: () => ({ top: FIELD_TOP, bottom: 300, width: 240, height: 200 }),
		scrollBy: () => {},
		after: (copy: HTMLElement) => {
			copies.push(copy);
			made.push(copy);
		}
	};
}

const GLOBALS = ['document', 'window'] as const;
const before = new Map<string, PropertyDescriptor | undefined>();

const getComputedStyle = (el: { style: object }) => el.style;

function stand(name: (typeof GLOBALS)[number], value: unknown): void {
	Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

beforeEach(() => {
	for (const name of GLOBALS) before.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
	copies = [];
	made = [];
	stand('document', { createElement: () => new FakeCopy() });
	stand('window', { innerHeight: 800, visualViewport: null, getComputedStyle });
});

afterEach(() => {
	for (const [name, descriptor] of before) {
		if (descriptor) Object.defineProperty(globalThis, name, descriptor);
		else Reflect.deleteProperty(globalThis, name);
	}
});

describe('fitToText', () => {
	it('makes the field as tall as its text, rounded up, and takes its own scroll back', () => {
		const text = field('one\ntwo\nthree', { rows: 2 });
		fitToText(text);
		expect(text.style.height).toBe('61px');
		expect(text.scrollTop).toBe(0);
	});

	it('never gets lower than its rows, also when empty', () => {
		const text = field('', { rows: 4 });
		fitToText(text);
		expect(text.style.height).toBe('81px');
	});

	it('measures at the width and in the font of the field, and leaves no copy behind', () => {
		fitToText(field('one'));
		expect(made).toHaveLength(2);
		expect(made[0]?.style).toMatchObject({
			width: '240px',
			fontSize: '17px',
			whiteSpace: 'pre-wrap'
		});
		expect(copies).toEqual([]);
	});
});

describe('caretBox', () => {
	it('is the line at the index, from the corner of the field', () => {
		expect(caretBox(field('one\ntwo three'), 7)).toEqual({ left: 30, top: 20, bottom: 40 });
	});

	it('is the corner itself in an empty field', () => {
		expect(caretBox(field(''), 0)).toEqual({ left: 0, top: 0, bottom: 20 });
	});
});

describe('visibleBand', () => {
	it('is the whole window where only the document scrolls', () => {
		const parent = box('visible', { top: 0, bottom: 5000 });
		expect(visibleBand(field('', { parent }))).toEqual({ top: 0, bottom: 800 });
	});

	it('ends at the padding of the nearest box that scrolls', () => {
		const outer = box('scroll', { top: 0, bottom: 100 });
		const scroller = box('auto', { top: 40, bottom: 700 }, outer);
		const parent = box('visible', { top: 90, bottom: 95 }, scroller);
		expect(visibleBand(field('', { parent }))).toEqual({ top: 50, bottom: 650 });
	});

	it('ends above a keyboard that covers the box', () => {
		const visualViewport = { offsetTop: 60, height: 340 };
		stand('window', { innerHeight: 800, visualViewport, getComputedStyle });
		const parent = box('auto', { top: 40, bottom: 700 });
		expect(visibleBand(field('', { parent }))).toEqual({ top: 60, bottom: 400 });
	});
});

describe('keepCaretClear', () => {
	const bar = { getBoundingClientRect: () => ({ top: 0, bottom: 60, width: 240, height: 60 }) };
	/** A box whose padding leaves the band 10 to 160. */
	const scroller = () => box('auto', { top: 0, bottom: 210 });

	it('scrolls a line under the bar out from below it, with a gap', () => {
		const parent = scroller();
		keepCaretClear(field('one\ntwo', { parent, caret: 7 }), bar);
		// The line ends at 140; the bar's top is at 100.
		expect(parent.scrolled).toEqual([{ top: 48, behavior: 'instant' }]);
	});

	it('leaves the same line where it is when no bar covers it', () => {
		const parent = scroller();
		keepCaretClear(field('one\ntwo', { parent, caret: 7 }), undefined);
		expect(parent.scrolled).toEqual([{ top: 0, behavior: 'instant' }]);
	});

	it('goes by the end of the selection, not by the end of the text', () => {
		const parent = scroller();
		keepCaretClear(field('one\ntwo', { parent, caret: 1 }), bar);
		expect(parent.scrolled).toEqual([{ top: 28, behavior: 'instant' }]);
	});
});
