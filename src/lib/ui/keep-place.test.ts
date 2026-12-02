import { describe, expect, it } from 'bun:test';
import { placeAfter, scrollingAncestor, type Scrollable } from './keep-place';

// A list already at the top has nothing to give back, so the rows below do move; that limit is a case too.

const scroller = (over: Partial<Scrollable> = {}): Scrollable => ({
	scrollHeight: 1000,
	clientHeight: 400,
	parentElement: null,
	...over
});

describe('placeAfter', () => {
	it('gives back exactly the height that left, so nothing below moves', () => {
		expect(placeAfter(300, 74, 600)).toBe(226);
	});

	/* At the top there is nothing to give back; the rows below do move, and no arithmetic hides it. */
	it('stops at the top rather than scrolling into nothing', () => {
		expect(placeAfter(40, 74, 600)).toBe(0);
		expect(placeAfter(0, 74, 600)).toBe(0);
	});

	/* The list is shorter now, so the last legal offset moved too. */
	it('never asks for an offset the shortened list no longer has', () => {
		expect(placeAfter(600, 74, 500)).toBe(500);
	});

	it('does nothing when nothing left', () => {
		expect(placeAfter(300, 0, 600)).toBe(300);
	});
});

describe('scrollingAncestor', () => {
	// The app scrolls in its own element, which has moved once; found at runtime so markup changes do not break it.
	it('finds the first ancestor that actually scrolls', () => {
		const page = scroller({ scrollHeight: 2000, clientHeight: 800 });
		const inner = scroller({ scrollHeight: 300, clientHeight: 300, parentElement: page });
		const row = scroller({ scrollHeight: 74, clientHeight: 74, parentElement: inner });
		expect(scrollingAncestor(row)).toBe(page);
	});

	it('answers with nothing when the page itself is short enough to fit', () => {
		const page = scroller({ scrollHeight: 400, clientHeight: 400 });
		const row = scroller({ scrollHeight: 74, clientHeight: 74, parentElement: page });
		expect(scrollingAncestor(row)).toBe(null);
	});

	it('answers with nothing for a node that has no ancestors at all', () => {
		expect(scrollingAncestor(null)).toBe(null);
	});
});
