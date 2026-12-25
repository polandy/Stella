import { describe, expect, it } from 'bun:test';
import { createTranslator } from '../i18n/translate';
import { findRecords, recordLabel, titleFits, type RecordEntry, type RecordKind } from './records';

const entry = (over: Partial<RecordEntry> & Pick<RecordEntry, 'id' | 'title'>): RecordEntry => ({
	kind: 'gift',
	stage: 'open',
	notedOn: '2026-10-03',
	doneOn: null,
	mine: true,
	author: null,
	also: null,
	...over
});

describe('titleFits', () => {
	it.each([
		['Teleskop', 'Teleskop', true],
		['teleskop', 'Das Teleskop für Oskar', true],
		['Das Teleskop', 'Teleskop', true],
		['Telskop', 'Teleskop', true],
		['Telesskop', 'Teleskop', true],
		['Rezept schicken', 'Rezept an Nina schicken', true],
		['Rezept senden', 'Rezept an Nina schicken', false],
		// A slip counts only from four letters on.
		['Tee', 'Tea', false],
		['Ball', 'Bell', true],
		['Ski', 'Skj', false],
		['Teleskop kaufen', 'Teleskop', true],
		['Fernglas', 'Teleskop', false],
		['', 'Teleskop', false],
		['   ', '', false],
		// One slip a word, not two.
		['Telxxkop', 'Teleskop', false],
		// Umlauts and case are folded.
		['MÜNZE', 'muenze', true],
		['Rezept', 'Rezeptbuch', false]
	])('%s against %s is %s', (said, title, fits) => {
		expect(titleFits(said, title)).toBe(fits);
	});

	it('compares every word of the shorter text, whichever side is shorter', () => {
		expect(titleFits('Rezept an Nina', 'Rezept')).toBe(true);
		expect(titleFits('Rezept', 'Rezept an Nina')).toBe(true);
		expect(titleFits('Rezept Oskar', 'Rezept an Nina')).toBe(false);
	});
});

describe('findRecords', () => {
	const ideas = [
		entry({ id: 'g1', title: 'Teleskop' }),
		entry({ id: 'g2', title: 'Teleskop für Kinder', notedOn: '2026-11-01' }),
		entry({ id: 'g3', title: 'Buch', stage: 'bought' }),
		entry({ id: 'g4', title: 'Teleskop', stage: 'done', doneOn: '2025-12-24' })
	];
	const find = (
		stages: Parameters<typeof findRecords>[2],
		said = 'Teleskop',
		kind: RecordKind = 'gift'
	) => findRecords(ideas, said, stages, kind).map((one) => one.id);

	it('finds none, one or several', () => {
		expect(find(['open'], 'Fernglas')).toEqual([]);
		expect(find(['open'], 'Buch')).toEqual([]);
		expect(find(['bought'], 'Buch')).toEqual(['g3']);
		expect(find(['open'])).toEqual(['g1', 'g2']);
	});

	it('looks at done records only where the stages name them', () => {
		expect(find(['open', 'bought'])).not.toContain('g4');
		expect(find(['open', 'bought', 'done'])).toEqual(['g1', 'g2', 'g4']);
	});

	it('takes only the records of the kind asked for', () => {
		expect(find(['open', 'bought', 'done'], 'Teleskop', 'todo')).toEqual([]);
	});

	it('finds a record by the other words it is known by', () => {
		const date = entry({
			id: 'd1',
			kind: 'date',
			title: 'anniversary',
			also: 'Hochzeitstag Jahrestag'
		});
		expect(findRecords([date], 'Hochzeitstag', ['open'], 'date')).toEqual([date]);
		expect(findRecords([date], 'Namenstag', ['open'], 'date')).toEqual([]);
	});

	it('finds nothing for words that are empty', () => {
		expect(find(['open', 'bought', 'done'], '  ')).toEqual([]);
	});
});

describe('recordLabel', () => {
	const en = createTranslator('en');
	const de = createTranslator('de');

	it('names an unlabelled yearly date by its translated kind', () => {
		const plain = entry({ id: 'd1', kind: 'date', title: 'anniversary', kindOnly: true });
		expect(recordLabel(plain, en)).toBe('Anniversary');
		expect(recordLabel(plain, de)).toBe('Jahrestag');
	});

	it('names an unlabelled custom date by the custom kind', () => {
		const plain = entry({ id: 'd2', kind: 'date', title: 'nameday', kindOnly: true });
		expect(recordLabel(plain, de)).toBe('Eigenes');
	});

	it('keeps any other record by its own title', () => {
		expect(recordLabel(entry({ id: 'g1', title: 'anniversary' }), de)).toBe('anniversary');
	});
});
