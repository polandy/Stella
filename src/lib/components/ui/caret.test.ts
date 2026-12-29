import { beforeEach, describe, expect, it } from 'bun:test';
import { activeHandle } from '#lib/mentions/picker.js';
import {
	caretBox,
	fitToText,
	keepCaretClear,
	keepHeadClear,
	signToType,
	visibleBand,
	type CaretPage,
	type PageElement
} from './caret';

// A fake layout stands in for the browser's: every line is 20 px high, every character 10 px wide.

const LINE = 20;
const CHAR = 10;
const FIELD_LEFT = 30;
const FIELD_TOP = 100;

/** Every hidden copy there was, and those still in the page. */
let made: FakeElement[] = [];
let copies: FakeElement[] = [];

class FakeElement implements PageElement<FakeElement> {
	parentElement: FakeElement | null = null;
	readonly set = new Map<string, string>();
	readonly style = {
		height: '',
		setProperty: (name: string, value: string) => void this.set.set(name, value)
	};
	readonly scrolled: ScrollToOptions[] = [];
	rect = { left: 0, top: 0, bottom: 0, width: 0, height: 0 };

	getBoundingClientRect() {
		return this.rect;
	}
	scrollBy(by: ScrollToOptions) {
		this.scrolled.push(by);
	}
	/** Lays the text out, and the mark after it. */
	append(...nodes: (string | FakeElement)[]) {
		const [text, end] = nodes;
		if (typeof text !== 'string' || !(end instanceof FakeElement)) return;
		const lines = text.split('\n');
		const top = FIELD_TOP + (lines.length - 1) * LINE;
		const left = FIELD_LEFT + (lines.at(-1) ?? '').length * CHAR;
		end.rect = { left, top, bottom: top + LINE, width: 0, height: LINE };
		const height = lines.length * LINE + 0.4;
		this.rect = {
			left: FIELD_LEFT,
			top: FIELD_TOP,
			bottom: FIELD_TOP + height,
			width: 240,
			height
		};
	}
	after(copy: FakeElement) {
		made.push(copy);
		copies.push(copy);
	}
	remove() {
		copies = copies.filter((copy) => copy !== this);
	}
}

class FakeField extends FakeElement {
	scrollTop = 7;
	constructor(
		readonly value: string,
		readonly rows: number,
		readonly selectionEnd: number
	) {
		super();
		this.set.set('font-size', '17px');
		this.rect = { left: FIELD_LEFT, top: FIELD_TOP, bottom: 300, width: 240, height: 200 };
	}
}

function box(
	overflowY: string,
	{ top, bottom }: { top: number; bottom: number },
	parent: FakeElement | null = null
): FakeElement {
	const el = new FakeElement();
	el.parentElement = parent;
	el.rect = { left: 0, top, bottom, width: 300, height: bottom - top };
	el.style.setProperty('overflow-y', overflowY);
	el.style.setProperty('padding-top', '10px');
	el.style.setProperty('padding-bottom', '50px');
	return el;
}

interface FieldOptions {
	rows?: number;
	parent?: FakeElement | null;
	caret?: number;
}

function field(value: string, { rows = 1, parent = null, caret = 0 }: FieldOptions = {}) {
	const text = new FakeField(value, rows, caret);
	text.parentElement = parent;
	return text;
}

const page: CaretPage<FakeElement> = {
	create: () => new FakeElement(),
	styleOf: (el) => ({ getPropertyValue: (name) => el.set.get(name) ?? '' }),
	view: () => ({ innerHeight: 800, visualViewport: null })
};

beforeEach(() => {
	made = [];
	copies = [];
});

describe('fitToText', () => {
	it('makes the field as tall as its text, rounded up, and takes its own scroll back', () => {
		const text = field('one\ntwo\nthree', { rows: 2 });
		fitToText(text, page);
		expect(text.style.height).toBe('61px');
		expect(text.scrollTop).toBe(0);
	});

	it('never gets lower than its rows, also when empty', () => {
		const text = field('', { rows: 4 });
		fitToText(text, page);
		expect(text.style.height).toBe('81px');
	});

	it('measures at the width and in the font of the field, and leaves no copy behind', () => {
		fitToText(field('one'), page);
		expect(made).toHaveLength(2);
		const style = made[0]?.set;
		expect(style?.get('width')).toBe('240px');
		expect(style?.get('font-size')).toBe('17px');
		expect(style?.get('white-space')).toBe('pre-wrap');
		expect(copies).toEqual([]);
	});
});

describe('caretBox', () => {
	it('is the line at the index, from the corner of the field', () => {
		expect(caretBox(field('one\ntwo three'), 7, page)).toEqual({ left: 30, top: 20, bottom: 40 });
	});

	it('is the corner itself in an empty field', () => {
		expect(caretBox(field(''), 0, page)).toEqual({ left: 0, top: 0, bottom: 20 });
	});
});

describe('visibleBand', () => {
	it('is the whole window where only the document scrolls', () => {
		const parent = box('visible', { top: 0, bottom: 5000 });
		expect(visibleBand(field('', { parent }), page)).toEqual({ top: 0, bottom: 800 });
	});

	it('ends at the padding of the nearest box that scrolls', () => {
		const outer = box('scroll', { top: 0, bottom: 100 });
		const scroller = box('auto', { top: 40, bottom: 700 }, outer);
		const parent = box('visible', { top: 90, bottom: 95 }, scroller);
		expect(visibleBand(field('', { parent }), page)).toEqual({ top: 50, bottom: 650 });
	});

	it('ends above a keyboard that covers the box', () => {
		const view = () => ({ innerHeight: 800, visualViewport: { offsetTop: 60, height: 340 } });
		const parent = box('auto', { top: 40, bottom: 700 });
		expect(visibleBand(field('', { parent }), { ...page, view })).toEqual({ top: 60, bottom: 400 });
	});
});

describe('keepCaretClear', () => {
	const bar = { getBoundingClientRect: () => ({ height: 60 }) };
	/** A box whose padding leaves the band 10 to 160. */
	const scroller = () => box('auto', { top: 0, bottom: 210 });

	it('scrolls a line under the bar out from below it, with a gap', () => {
		const parent = scroller();
		keepCaretClear(field('one\ntwo', { parent, caret: 7 }), bar, page);
		// The line ends at 140; the bar's top is at 100.
		expect(parent.scrolled).toEqual([{ top: 48, behavior: 'instant' }]);
	});

	it('leaves the same line where it is when no bar covers it', () => {
		const parent = scroller();
		keepCaretClear(field('one\ntwo', { parent, caret: 7 }), undefined, page);
		expect(parent.scrolled).toEqual([{ top: 0, behavior: 'instant' }]);
	});

	it('scrolls a line out from below what sticks over the top', () => {
		const parent = scroller();
		const head = { getBoundingClientRect: () => ({ height: 100 }) };
		keepCaretClear(field('one\ntwo', { parent, caret: 1 }), undefined, page, head);
		// The line starts at 100; the head ends at 110.
		expect(parent.scrolled).toEqual([{ top: -18, behavior: 'instant' }]);
	});

	it('goes by the end of the selection, not by the end of the text', () => {
		const parent = scroller();
		keepCaretClear(field('one\ntwo', { parent, caret: 1 }), bar, page);
		expect(parent.scrolled).toEqual([{ top: 28, behavior: 'instant' }]);
	});
});

describe('keepHeadClear', () => {
	const bar = { getBoundingClientRect: () => ({ height: 60 }) };
	/** A block in a box whose padding leaves the band 10 to 160, 10 to 100 above the bar. */
	const scrolledFor = (block: { top: number; bottom: number }) => {
		const parent = box('auto', { top: 0, bottom: 210 });
		keepHeadClear(box('visible', block, parent), bar, page);
		return parent.scrolled;
	};

	it('scrolls a block below the bar up until all of it shows', () => {
		expect(scrolledFor({ top: 300, bottom: 340 })).toEqual([{ top: 248, behavior: 'instant' }]);
	});

	it('brings the start of a block taller than the room to the top', () => {
		expect(scrolledFor({ top: 300, bottom: 900 })).toEqual([{ top: 282, behavior: 'instant' }]);
	});

	it('scrolls back to a block that starts above', () => {
		expect(scrolledFor({ top: -200, bottom: 400 })).toEqual([{ top: -218, behavior: 'instant' }]);
	});

	it('keeps a block clear of what sticks over the top as well', () => {
		const parent = box('auto', { top: 0, bottom: 210 });
		const head = { getBoundingClientRect: () => ({ height: 30 }) };
		keepHeadClear(box('visible', { top: 20, bottom: 40 }, parent), bar, page, head);
		// The band starts at 10, the head ends at 40, and 8 are kept free: the block moves down 28.
		expect(parent.scrolled).toEqual([{ top: -28, behavior: 'instant' }]);
	});

	it('leaves a block in view where it is', () => {
		expect(scrolledFor({ top: 30, bottom: 60 })).toEqual([{ top: 0, behavior: 'instant' }]);
	});
});

describe('signToType', () => {
	it('types the sign alone at the start, after a space or an opening bracket', () => {
		expect(signToType('', 0, '@')).toBe('@');
		expect(signToType('met ', 4, '@')).toBe('@');
		expect(signToType('one\n', 4, '#')).toBe('#');
		expect(signToType('hut (', 5, '#')).toBe('#');
	});

	it('sets it off from the word before the caret, so its list opens', () => {
		expect(signToType('met', 3, '@')).toBe(' @');
		expect(signToType('hut, sun', 4, '#')).toBe(' #');
		expect(signToType('mail a@', 7, '@')).toBe(' @');
		const typed = `met${signToType('met', 3, '@')}`;
		expect(activeHandle(typed, typed.length)).toEqual({ start: 4, query: '' });
	});

	it('types none where the same sign was just typed', () => {
		expect(signToType('@', 1, '@')).toBe('');
		expect(signToType('up #', 4, '#')).toBe('');
		expect(signToType('up @', 4, '#')).toBe(' #');
	});
});
