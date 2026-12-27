import { describe, expect, it } from 'bun:test';
import { createTranslator } from '../i18n/translate';
import {
	findMoments,
	findRecords,
	recordLabel,
	titleFits,
	type RecordEntry,
	type RecordKind
} from './records';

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

describe('findMoments', () => {
	const TODAY = '2026-12-21';
	const moment = (id: string, notedOn: string, title: string, over: Partial<RecordEntry> = {}) =>
		entry({ id, title, notedOn, kind: 'moment', ...over });
	const theirs = { mine: false, author: 'Nina' };
	const find = (all: RecordEntry[], said: string, day: string | null = null) =>
		findMoments(all, said, day, TODAY).map(({ id }) => id);

	it('looks for words among the last 60 days, today and the 60th day included', () => {
		const all = [
			moment('today', TODAY, 'Im Kino'),
			moment('last', '2026-10-22', 'Kino mit Lea'),
			moment('older', '2026-10-21', 'Kino'),
			moment('other', '2026-12-20', 'Im Zoo'),
			moment('ahead', '2026-12-22', 'Kino')
		];
		expect(find(all, 'Kino')).toEqual(['today', 'last']);
		expect(find(all, '')).toEqual([]);
	});

	it('finds one by its day however old it is, whatever it says', () => {
		const all = [moment('old', '2024-05-03', 'Im Zoo'), moment('new', '2026-12-20', 'Kino')];
		expect(find(all, '', '2024-05-03')).toEqual(['old']);
		expect(find(all, 'Kino', '2024-05-03')).toEqual(['old']);
		expect(find(all, 'Kino', '2024-05-04')).toEqual([]);
	});

	it('tells two of a day apart by the words, else gives both', () => {
		const all = [moment('a', '2026-12-20', 'Im Zoo'), moment('b', '2026-12-20', 'Kino')];
		expect(find(all, 'Zoo', '2026-12-20')).toEqual(['a']);
		expect(find(all, 'Bad', '2026-12-20')).toEqual(['a', 'b']);
	});

	it('gives somebody else’s only where none of the member’s fits', () => {
		const both = [moment('n', '2026-12-20', 'Kino', theirs), moment('m', '2026-12-19', 'Kino')];
		expect(find(both, 'Kino')).toEqual(['m']);
		expect(find(both, 'Kino', '2026-12-20')).toEqual(['n']);
		const sameDay = [moment('n', '2026-12-20', 'Zoo', theirs), moment('m', '2026-12-20', 'Kino')];
		expect(find(sameDay, 'Zoo', '2026-12-20')).toEqual(['n']);
		expect(find(sameDay, '', '2026-12-20')).toEqual(['m']);
	});

	it('knows a moment by its title and by whom it mentions', () => {
		const handles = [{ id: 'tom', handle: '@TomHuber', name: 'Tom Huber' }];
		const all = [
			moment('t', '2026-12-20', 'Schön war es', { also: 'Konzert' }),
			moment('m', '2026-12-19', 'Eis mit @{contact:tom}', { content: { handles } })
		];
		expect(find(all, 'Konzert')).toEqual(['t']);
		expect(find(all, 'Eis mit Tom')).toEqual(['m']);
	});
});
