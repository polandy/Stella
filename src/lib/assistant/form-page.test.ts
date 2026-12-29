import { describe, expect, it } from 'bun:test';
import { formCard, wholeSeconds } from './form-page';

const DEFAULT = 'Line one.\nLine two.';

describe('formCard', () => {
	const card = (field: string, stored = DEFAULT, saved = false) =>
		formCard({ field, stored, fallback: DEFAULT, saved });

	it('is the default, with nothing to do', () => {
		expect(card(DEFAULT)).toEqual({ line: 'default', canReset: false, canSave: false });
	});

	it('counts blanks around and CRLF as no change', () => {
		expect(card(' Line one.\r\nLine two.\n\n')).toEqual({
			line: 'default',
			canReset: false,
			canSave: false
		});
	});

	it('is not saved yet once the field differs from what holds', () => {
		expect(card('Short.')).toEqual({ line: 'unsaved', canReset: true, canSave: true });
	});

	it('offers to save the default over a form of the household’s own', () => {
		expect(card(DEFAULT, 'Short.')).toEqual({ line: 'unsaved', canReset: false, canSave: true });
	});

	it('says nothing for an unchanged own form, until it has just been saved', () => {
		expect(card('Short.', 'Short.')).toEqual({ line: null, canReset: true, canSave: false });
		expect(card('Short.', 'Short.', true)).toEqual({
			line: 'saved',
			canReset: true,
			canSave: false
		});
	});

	it('prefers "the default" and "not saved" over "saved"', () => {
		expect(card(DEFAULT, DEFAULT, true).line).toBe('default');
		expect(card('Short!', 'Short.', true).line).toBe('unsaved');
	});

	it('has nothing to save in an empty form or one of line breaks only', () => {
		expect(card('')).toEqual({ line: 'empty', canReset: true, canSave: false });
		expect(card('\n\n \n')).toEqual({ line: 'empty', canReset: true, canSave: false });
	});
});

describe('wholeSeconds', () => {
	it('rounds to whole seconds, never to none', () => {
		expect([0, 400, 1400, 1500, 12_000].map(wholeSeconds)).toEqual([1, 1, 1, 2, 12]);
	});
});
