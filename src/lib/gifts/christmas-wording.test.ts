import { describe, expect, test } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import { christmasWording } from './christmas-wording';

const en = createTranslator('en');
const de = createTranslator('de');

const summary = (people: number, ready: number, toBuy: number, nothing: number) => ({
	people,
	ready,
	toBuy,
	nothing,
	firstWithNothing: nothing > 0 ? 'Rosa' : null
});

const cases = [
	{
		name: 'nobody has no chip',
		counts: summary(0, 0, 0, 0),
		en: ['No gift ideas yet', null],
		de: ['Noch keine Geschenkideen', null]
	},
	{
		name: 'all ready',
		counts: summary(3, 3, 0, 0),
		en: ['3 of 3 gifts ready', 'Ready'],
		de: ['3 von 3 Geschenken bereit', 'Bereit']
	},
	{
		name: 'some still to buy',
		counts: summary(3, 2, 1, 0),
		en: ['2 of 3 gifts ready · 1 still to buy', '1 to buy'],
		de: ['2 von 3 Geschenken bereit · 1 noch zu besorgen', '1 zu besorgen']
	},
	{
		name: 'one person without a gift is named',
		counts: summary(3, 2, 0, 1),
		en: ['2 of 3 gifts ready · Rosa has nothing yet', '1 missing'],
		de: ['2 von 3 Geschenken bereit · Rosa hat noch nichts', '1 fehlt']
	},
	{
		name: 'several people without a gift are counted, before those to buy',
		counts: summary(4, 1, 1, 2),
		en: ['1 of 4 gifts ready · 2 people have nothing yet', '2 missing'],
		de: ['1 von 4 Geschenken bereit · 2 Personen haben noch nichts', '2 fehlen']
	},
	{
		name: 'one person is one gift',
		counts: summary(1, 1, 0, 0),
		en: ['1 of 1 gift ready', 'Ready'],
		de: ['1 von 1 Geschenk bereit', 'Bereit']
	},
	{
		name: 'one person with an idea only',
		counts: summary(1, 0, 1, 0),
		en: ['0 of 1 gift ready · 1 still to buy', '1 to buy'],
		de: ['0 von 1 Geschenk bereit · 1 noch zu besorgen', '1 zu besorgen']
	},
	{
		name: 'one person without a gift',
		counts: summary(1, 0, 0, 1),
		en: ['0 of 1 gift ready · Rosa has nothing yet', '1 missing'],
		de: ['0 von 1 Geschenk bereit · Rosa hat noch nichts', '1 fehlt']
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

	test('the chip is open while something is to buy or missing, and done when all is ready', () => {
		expect([
			christmasWording(en, summary(3, 2, 1, 0)).chip?.open,
			christmasWording(en, summary(3, 2, 0, 1)).chip?.open,
			christmasWording(en, summary(3, 3, 0, 0)).chip?.open
		]).toEqual([true, true, false]);
	});
});
