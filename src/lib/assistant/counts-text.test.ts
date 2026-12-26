import { describe, expect, it } from 'bun:test';
import { createTranslator } from '../i18n/translate';
import { NO_RECORDS, RECORD_COUNT_KINDS, countsValue } from '../commands/record-counts';
import { countsText } from './counts-text';

const text = (how: 'lost' | 'joined', counts: object, locale: 'en' | 'de' = 'en') =>
	countsText(createTranslator(locale), locale, how, countsValue({ ...NO_RECORDS, ...counts }));

describe('countsText', () => {
	it('names what there is, one and several, in either language', () => {
		const counts = { note: 2, relationship: 1, giftIdea: 11 };
		expect(text('lost', counts)).toBe('2 notes, 1 relationship, 11 gift ideas');
		expect(text('lost', counts, 'de')).toBe('2 Notizen, 1 Beziehung und 11 Geschenkideen');
	});

	it('leaves a moment about others too out of what is lost, not out of what comes across', () => {
		expect(text('lost', { sharedMoment: 2 })).toBe('nothing on record');
		expect(text('joined', { moment: 1, sharedMoment: 2 })).toBe('3 moments');
	});

	it('leaves the photos of such a moment out of what is lost, too', () => {
		expect(text('lost', { photo: 1, sharedMoment: 1, sharedPhoto: 3 })).toBe('1 photo');
		expect(text('joined', { photo: 1, sharedPhoto: 3 })).toBe('4 photos');
	});

	it('names tags and dates in German so that neither reads as days or data', () => {
		expect(text('lost', { tag: 1, date: 1 }, 'de')).toBe('1 wichtiges Datum und 1 Schlagwort');
		expect(text('lost', { tag: 2, date: 2 }, 'de')).toBe('2 wichtige Daten und 2 Schlagwörter');
	});

	it('has words for every kind that is counted', () => {
		for (const kind of RECORD_COUNT_KINDS)
			expect([kind, text('joined', { [kind]: 1 })]).toEqual([
				kind,
				expect.stringMatching(/^1 \p{L}/u)
			]);
	});

	it('says there is nothing for a value it cannot read', () => {
		expect(countsText(createTranslator('en'), 'en', 'lost', '{')).toBe('nothing on record');
	});
});
