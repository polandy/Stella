import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import { circleKindLabel } from './labels';

describe('circleKindLabel', () => {
	it('names a kind Stella knows in the reader’s language', () => {
		expect(circleKindLabel(createTranslator('de'), 'club')).toBe('Verein');
		expect(circleKindLabel(createTranslator('en'), 'club')).toBe('Club');
	});

	it('shows a stored value it has no word for as it stands', () => {
		expect(circleKindLabel(createTranslator('de'), 'kegelclub')).toBe('kegelclub');
	});
});
