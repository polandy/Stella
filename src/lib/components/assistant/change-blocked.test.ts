import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import { BLOCKED, isBoxless } from './change-blocked';

describe('a row that cannot be saved', () => {
	it('has no box only where there is nothing to keep or leave', () => {
		const reasons = Object.keys(BLOCKED) as (keyof typeof BLOCKED)[];
		expect(reasons.filter(isBoxless).sort()).toEqual([
			'hasPhotos',
			'noLink',
			'noRecord',
			'notAdmin',
			'notMine'
		]);
		expect(isBoxless(null)).toBe(false);
	});

	it('says why an own-words row waits, never as the member’s mistake', () => {
		const t = createTranslator('en');
		const { notMine, reword, hasPhotos } = BLOCKED;
		expect(t(notMine.say)).toBe('Only the person who wrote it can change or remove it.');
		expect(t(reword.say)).toBe('Stella can’t tell what to change in it. Correct the text here.');
		expect(t(hasPhotos.say)).toBe(
			'This moment holds photos, so it stays. Open its page to remove it.'
		);
		expect([notMine, reword, hasPhotos].map(({ wrong }) => wrong)).toEqual([false, false, false]);
	});
});
