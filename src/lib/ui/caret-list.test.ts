import { describe, expect, it } from 'bun:test';
import { listBesideCaret, scrollToClear } from './caret-list';

describe('listBesideCaret', () => {
	it('starts at the caret where the list fits', () => {
		expect(listBesideCaret(40, 600)).toEqual({ left: 40, width: 320 });
	});

	it('moves left near the end of the line, so it stays within the field', () => {
		expect(listBesideCaret(500, 600)).toEqual({ left: 280, width: 320 });
	});

	it('is as wide as a field narrower than itself', () => {
		expect(listBesideCaret(200, 260)).toEqual({ left: 0, width: 260 });
	});
});

describe('scrollToClear', () => {
	const clear = { top: 60, bottom: 500 };

	it('does not scroll while the caret is in view', () => {
		expect(scrollToClear({ top: 100, bottom: 120 }, clear, 8)).toBe(0);
	});

	it('scrolls down until the line stands a gap above what covers the foot', () => {
		expect(scrollToClear({ top: 510, bottom: 530 }, clear, 8)).toBe(38);
		expect(scrollToClear({ top: 475, bottom: 495 }, clear, 8)).toBe(3);
	});

	it('scrolls up to a line above the view', () => {
		expect(scrollToClear({ top: 40, bottom: 60 }, clear, 8)).toBe(-28);
	});
});
