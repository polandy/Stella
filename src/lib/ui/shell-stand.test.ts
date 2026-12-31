import { describe, expect, it } from 'bun:test';
import { isLeftShort, keyboardNow, type KeyboardSight } from './shell-stand';

const whole = { height: 1016, scale: 1 };
const small = { height: 560, scale: 1 };
/** An iPad mini in portrait with nothing written in. */
const idle: KeyboardSight = { view: whole, windowHeight: 1016, isWriting: false, before: 'gone' };

describe('keyboardNow', () => {
	it('is gone while no field holds the cursor, even where the view stays small', () => {
		expect(keyboardNow(idle)).toBe('gone');
		expect(keyboardNow({ ...idle, view: small, before: 'up' })).toBe('gone');
	});

	it('is up while a field is written in and part of the window is covered', () => {
		expect(keyboardNow({ ...idle, view: small, isWriting: true })).toBe('up');
	});

	it('counts the bar of a hardware keyboard as a keyboard', () => {
		expect(keyboardNow({ ...idle, view: { ...whole, height: 961 }, isWriting: true })).toBe('up');
	});

	it('is gone once the whole window shows again, with the cursor still in the field', () => {
		expect(keyboardNow({ ...idle, isWriting: true, before: 'up' })).toBe('gone');
	});

	it('takes a view a fraction of a pixel short for the whole window', () => {
		const view = { ...whole, height: 1015.5 };
		expect(keyboardNow({ ...idle, view, isWriting: true, before: 'up' })).toBe('gone');
	});

	it('is awaited in a field just tapped, before the view gets smaller', () => {
		expect(keyboardNow({ ...idle, isWriting: true })).toBe('awaited');
		expect(keyboardNow({ ...idle, isWriting: true, before: 'awaited' })).toBe('awaited');
	});

	it('says nothing while the page is pinched larger', () => {
		expect(keyboardNow({ ...idle, view: { height: 508, scale: 2 } })).toBeNull();
	});

	it('goes by the cursor alone without a visual viewport', () => {
		expect(keyboardNow({ ...idle, view: null })).toBe('gone');
		expect(keyboardNow({ ...idle, view: null, isWriting: true })).toBe('awaited');
	});
});

describe('isLeftShort', () => {
	it('tells a keyboard’s height from an address bar’s', () => {
		expect(isLeftShort(560, 1016)).toBe(true);
		expect(isLeftShort(926, 1016)).toBe(false);
		expect(isLeftShort(1016, 1016)).toBe(false);
	});
});
