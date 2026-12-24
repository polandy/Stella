import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import { countLabel, summariseRestore, tableLabel } from './labels';

// The real catalogues, so a wording change is made in both languages at once.

const en = createTranslator('en');
const de = createTranslator('de');

describe('countLabel', () => {
	it('uses the singular for one and the plural for the rest', () => {
		expect(countLabel(en, 'contact', 1)).toBe('1 person');
		expect(countLabel(en, 'contact', 12)).toBe('12 people');
		expect(countLabel(en, 'journal_entry', 2)).toBe('2 journal entries');
	});

	it('reads the same report in German', () => {
		expect(countLabel(de, 'contact', 1)).toBe('1 Person');
		expect(countLabel(de, 'contact', 12)).toBe('12 Menschen');
		expect(countLabel(de, 'journal_entry', 2)).toBe('2 Tagebucheinträge');
	});

	it('still says something for a table it has no words for', () => {
		expect(countLabel(en, 'something_new', 3)).toBe('3 × something_new');
		expect(tableLabel(en, 'something_new', 3)).toBe('something_new');
	});
});

describe('summariseRestore', () => {
	it('reads people first, then what hangs off them', () => {
		const lines = summariseRestore({ note: 2, contact: 3 }, {});
		expect(lines.map((l) => l.table)).toEqual(['contact', 'note']);
	});

	it('keeps a kind that was entirely already here, which is the answer to a second import', () => {
		const lines = summariseRestore({ contact: 0 }, { contact: 12 });
		expect(lines).toEqual([{ table: 'contact', added: 0, skipped: 12 }]);
	});

	it('reports the outing ideas a restore brought, after the to-dos, in both languages', () => {
		const lines = summariseRestore({ activity_idea: 2, todo: 1 }, {});
		expect(lines.map((l) => l.table)).toEqual(['todo', 'activity_idea']);
		expect(countLabel(en, 'activity_idea', 2)).toBe('2 outing ideas');
		expect(countLabel(de, 'activity_idea', 1)).toBe('1 Unternehmungsidee');
	});

	it('reports the gift stock a restore brought, after the gifts, in both languages', () => {
		const lines = summariseRestore({ gift_stock_item: 1, gift: 2 }, {});
		expect(lines.map((l) => l.table)).toEqual(['gift', 'gift_stock_item']);
		expect(countLabel(en, 'gift_stock_item', 1)).toBe('1 stock item');
		expect(countLabel(de, 'gift_stock_item', 2)).toBe('2 Einträge im Vorrat');
	});

	it('the Christmas list has a label in both languages', () => {
		const lines = summariseRestore({ gift_occasion_person: 2, gift_stock_item: 1 }, {});
		expect(lines.map((l) => l.table)).toEqual(['gift_stock_item', 'gift_occasion_person']);
		expect(countLabel(en, 'gift_occasion_person', 1)).toBe('1 Christmas list entry');
		expect(countLabel(en, 'gift_occasion_person', 2)).toBe('2 Christmas list entries');
		expect(countLabel(de, 'gift_occasion_person', 1)).toBe('1 Eintrag auf der Weihnachtsliste');
		expect(countLabel(de, 'gift_occasion_person', 2)).toBe('2 Einträge auf der Weihnachtsliste');
	});

	it('leaves out a kind the archive had none of', () => {
		expect(summariseRestore({ contact: 1 }, { contact: 0 }).map((l) => l.table)).toEqual([
			'contact'
		]);
	});
});
