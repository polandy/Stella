import { describe, expect, it } from 'bun:test';
import { leavingStyle, LEAVE_MS, type LeavingBox } from './leaving';

// What the list gives back is read off the list, not this shape: a row's height and its space in the list differ.

const row: LeavingBox = {
	height: 74,
	paddingTop: 8,
	paddingBottom: 8,
	marginBottom: 0,
	borderWidth: 1
};

describe('leavingStyle', () => {
	it('leaves the row untouched at the start, except for clipping what it closes over', () => {
		const style = leavingStyle(row, 1);
		expect(style).toContain('opacity: 1');
		expect(style).toContain('height: 74px');
		expect(style).toContain('padding-top: 8px');
		expect(style).toContain('overflow: hidden');
	});

	it('closes every part of the box, not only its height', () => {
		const style = leavingStyle(row, 0);
		for (const gone of [
			'height: 0px',
			'padding-top: 0px',
			'padding-bottom: 0px',
			'border-width: 0px',
			'opacity: 0'
		]) {
			expect(style).toContain(gone);
		}
	});

	// Faded well before the height closes, so the eye reads *gone* first and *shorter* second.
	it('has finished fading while the height is still closing', () => {
		expect(leavingStyle(row, 0.45)).toContain('opacity: 1');
		expect(leavingStyle(row, 0.2)).toContain('opacity: 0.444');
		expect(leavingStyle(row, 0.45)).not.toContain('height: 0px');
	});
});

describe('LEAVE_MS', () => {
	it('is the measured duration, not a number typed into a component', () => {
		expect(LEAVE_MS).toBe(200);
	});
});
