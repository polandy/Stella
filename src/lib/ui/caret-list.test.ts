import { describe, expect, it } from 'bun:test';
import { listBesideCaret, scrollToClear } from './caret-list';

describe('listBesideCaret', () => {
	it('starts at the caret, held between the two ends of the field whatever its width', () => {
		expect(listBesideCaret(40.5)).toEqual({
			left: 'clamp(0px, 40.5px, 100% - min(320px, 100%))',
			width: 'min(320px, 100%)'
		});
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
