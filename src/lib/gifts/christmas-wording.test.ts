import { describe, expect, test } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import { christmasWording } from './christmas-wording';

const en = createTranslator('en');
const de = createTranslator('de');

const summary = (people: number, ready: number, nothing = 0) => ({
	people,
	ready,
	toBuy: people - ready - nothing,
	nothing
});

const cases = [
	{
		name: 'nobody has no chip',
		counts: summary(0, 0),
		en: ['No gift ideas yet', null],
		de: ['Noch keine Geschenkideen', null]
	},
	{
		name: 'all ready',
		counts: summary(3, 3),
		en: ['3 of 3 gifts ready', 'Ready'],
		de: ['3 von 3 Geschenken bereit', 'Bereit']
	},
	{
		name: 'some still to buy',
		counts: summary(3, 2),
		en: ['2 of 3 gifts ready · 1 still to buy', '1 to buy'],
		de: ['2 von 3 Geschenken bereit · 1 noch zu besorgen', '1 zu besorgen']
	},
	{
		name: 'somebody without any idea is still to buy',
		counts: summary(7, 4, 1),
		en: ['4 of 7 gifts ready · 3 still to buy', '3 to buy'],
		de: ['4 von 7 Geschenken bereit · 3 noch zu besorgen', '3 zu besorgen']
	},
	{
		name: 'one person with nothing only',
		counts: summary(1, 0, 1),
		en: ['0 of 1 gift ready · 1 still to buy', '1 to buy'],
		de: ['0 von 1 Geschenk bereit · 1 noch zu besorgen', '1 zu besorgen']
	},
	{
		name: 'one person is one gift',
		counts: summary(1, 1),
		en: ['1 of 1 gift ready', 'Ready'],
		de: ['1 von 1 Geschenk bereit', 'Bereit']
	},
	{
		name: 'one person with an idea only',
		counts: summary(1, 0),
		en: ['0 of 1 gift ready · 1 still to buy', '1 to buy'],
		de: ['0 von 1 Geschenk bereit · 1 noch zu besorgen', '1 zu besorgen']
	}
];

describe('christmasWording', () => {
	for (const { name, counts, ...expected } of cases) {
		test(name, () => {
			const said = (t: typeof en) => {
				const found = christmasWording(t, counts);
				return [found.line, found.chip?.text ?? null];
			};
			expect({ en: said(en), de: said(de) }).toEqual(expected);
		});
	}

	test('the chip is open while something is to buy, and done when all is ready', () => {
		expect([
			christmasWording(en, summary(3, 2)).chip?.open,
			christmasWording(en, summary(3, 3)).chip?.open
		]).toEqual([true, false]);
	});
});
