import { describe, expect, it } from 'bun:test';
import { proposalsOf } from './filing';
import { NOBODY, type RecordedPerson } from './person-facts';
import { previewOf, setItemsOf, wordsOf } from './preview';
import type { Proposal } from './proposals';
import type { RawChange } from './reading';
import type { RecordEntry } from './records';
import { chosenAs, edited, fieldKey, reviewOf, toggled, unwritten, type Review } from './review';
import { settle } from './settle';

// The rows of a member's own moments and notes, and of a description and a gender (docs/dev/02 §2.28.16), from the model's answer to the command.

const TODAY = '2026-12-21';
const people = [
	{
		...{ id: 'lea', displayName: 'Lea Brunner', firstName: 'Lea', lastName: 'Brunner' },
		...{ nickname: null, formerName: null }
	}
];
const raw = (action: string, text: string | null, when: string | null = null): RawChange => ({
	...{ action, person: 'Lea', other: null, relation: null, text, when }
});
const filed = (said: string, change: RawChange) => {
	const settled = settle([change], said, TODAY, { people, links: [], named: [] });
	const { proposals, unread } = proposalsOf(settled.changes, TODAY);
	return { proposals, unread: unread + settled.unread };
};

const entry = (over: Partial<RecordEntry> = {}): RecordEntry => ({
	...{ id: 'e1', kind: 'moment', title: 'Mit Lea im Kino', stage: 'open' },
	...{ notedOn: '2026-12-20', doneOn: null, mine: true, author: null, also: null },
	...over
});
const reviewed = (
	proposals: Proposal[],
	found: RecordEntry[],
	person: Partial<RecordedPerson> = {}
): Review =>
	reviewOf(
		{
			...{ intent: 'change', notYet: [], unread: 0, context: {} },
			people: [{ status: 'known', id: 'lea' }],
			proposals: proposals.map((one) => ({ ...one, found: { lea: found } })),
			names: { lea: 'Lea Brunner' },
			records: { lea: { ...NOBODY, displayName: 'Lea Brunner', ...person } }
		},
		'text'
	);
const rowsIn = (review: Review) =>
	previewOf(review, {
		...{ photos: 0, anchorId: null, referenced: [], subjectIds: [], allowed: () => true },
		...{ locale: 'de', visibility: 'shared' }
	});
const rowOf = (review: Review) => rowsIn(review).find(({ key }) => key === '0');
const itemsOf = (review: Review) =>
	setItemsOf(review, rowsIn(review), { visibility: 'shared', issuedAt: 1, newId: () => 'id' });

const CHANGE = 'Im Moment von gestern mit Lea steht Kino, richtig ist Theater';
const change = () => filed(CHANGE, raw('moment_change', 'Kino -> Theater', 'gestern')).proposals;

describe('the model’s answer as a proposal', () => {
	it('keeps the words to replace, the new ones and the day of the moment', () => {
		expect(change()).toMatchObject([
			{ kind: 'momentChange', text: 'Kino', renamed: 'Theater', day: '2026-12-20' }
		]);
		const { proposals } = filed(
			'Lösch den Moment von gestern mit Lea',
			raw('moment_remove', null, 'gestern')
		);
		expect(proposals).toMatchObject([{ kind: 'momentRemove', text: '', day: '2026-12-20' }]);
	});

	it('counts one as unread that names neither words nor a day', () => {
		const nothing = { proposals: [], unread: 1 };
		expect(filed('Lösch den Moment mit Lea', raw('moment_remove', null))).toEqual(nothing);
		expect(filed('Leas Notiz von gestern', raw('note_change', null, 'gestern'))).toEqual(nothing);
		expect(filed('Beschreib Lea', raw('describe', null))).toEqual(nothing);
	});

	it('reads new words alone as such only for a moment its day finds', () => {
		expect(filed(CHANGE, raw('moment_change', '-> Theater', 'gestern')).proposals).toMatchObject([
			{ kind: 'momentChange', text: '', renamed: 'Theater', day: '2026-12-20' }
		]);
		const unread = { proposals: [], unread: 1 };
		expect(filed('Lea: Theater', raw('moment_change', '-> Theater'))).toEqual(unread);
		expect(filed('Lea: Geige', raw('note_change', '-> Geige'))).toEqual(unread);
	});

	it('sets a gender only where the sentence says it, and drops one read into it without a word', () => {
		expect(filed('Lea ist weiblich', raw('gender_set', 'weiblich')).proposals).toMatchObject([
			{ kind: 'gender', text: 'female' }
		]);
		expect(filed('Lea ist da, sie bleibt', raw('gender_set', 'female'))).toEqual({
			proposals: [],
			unread: 0
		});
		expect(filed('Lea ist weiblich', raw('gender_set', 'male'))).toEqual({
			proposals: [],
			unread: 1
		});
	});
});

describe('the row of a moment put right', () => {
	it('shows the text before and after, ticked, with the moment row left out', () => {
		const review = reviewed(change(), [entry()]);
		expect(rowOf(review)).toMatchObject({
			action: 'journal.edit',
			risk: 'changes',
			ticked: true,
			blockedBy: null,
			fields: [{ name: 'text', before: 'Mit Lea im Kino', after: 'Mit Lea im Theater' }]
		});
		expect(rowsIn(review).find(({ action }) => action === 'moment')?.ticked).toBe(false);
		expect(itemsOf(review)).toMatchObject([
			{
				expect: 'Mit Lea im Kino',
				command: {
					type: 'journal.edit',
					payload: { contactId: 'lea', entryId: 'e1', body: 'Mit Lea im Theater', title: null }
				}
			}
		]);
	});

	it('keeps its mentions and compares the text as it is stored', () => {
		const handles = [{ id: 'tom', handle: '@TomHuber', name: 'Tom Huber' }];
		const stored = entry({ title: 'Mit @{contact:tom} im Kino', content: { handles } });
		const review = reviewed(change(), [stored]);
		expect(rowOf(review)?.fields).toMatchObject([
			{ before: 'Mit @TomHuber im Kino', after: 'Mit @TomHuber im Theater' }
		]);
		expect(itemsOf(review)).toMatchObject([
			{
				expect: 'Mit @{contact:tom} im Kino',
				command: { payload: { body: 'Mit @{contact:tom} im Theater' } }
			}
		]);
	});

	it('asks for the text where the words are not in it, and sends what the member then writes', () => {
		const review = reviewed(change(), [entry({ title: 'Mit Lea\nim Zoo' })]);
		expect(rowOf(review)).toMatchObject({
			blockedBy: 'reword',
			fields: [{ before: null, after: 'Mit Lea\nim Zoo', edit: { type: 'text', lines: true } }]
		});
		expect(itemsOf(review)).toEqual([]);
		const typed = edited(review, fieldKey('0', 'text'), 'Mit Lea\nim Theater', true);
		expect(rowOf(typed)).toMatchObject({
			blockedBy: null,
			fields: [{ before: 'Mit Lea\nim Zoo' }]
		});
		expect(itemsOf(typed)).toMatchObject([
			{ command: { payload: { body: 'Mit Lea\nim Theater' } } }
		]);
	});

	it('replaces the whole text of the day’s moment by new words alone', () => {
		const { proposals } = filed(CHANGE, raw('moment_change', '-> Theater', 'gestern'));
		expect(itemsOf(reviewed(proposals, [entry({ title: 'Mit Lea\nim Kino' })]))).toMatchObject([
			{ expect: 'Mit Lea\nim Kino', command: { payload: { body: 'Theater' } } }
		]);
	});

	it('takes words without an arrow for those to look for, and waits for the new text', () => {
		const { proposals } = filed(CHANGE, raw('moment_change', 'Theater', 'gestern'));
		const review = reviewed(proposals, [entry()]);
		expect(rowOf(review)).toMatchObject({
			blockedBy: 'reword',
			fields: [{ before: null, after: 'Mit Lea im Kino' }]
		});
		expect(itemsOf(review)).toEqual([]);
	});

	it('cannot be saved emptied, and is no row where the text says it already', () => {
		const emptied = edited(reviewed(change(), [entry()]), fieldKey('0', 'text'), ' ', true);
		expect(rowOf(emptied)?.blockedBy).toBe('empty');
		expect(rowOf(reviewed(change(), [entry({ title: 'Im Theater' })]))).toBeUndefined();
	});

	it('names who wrote somebody else’s, and sends nothing', () => {
		const review = reviewed(change(), [entry({ mine: false, author: 'Nina' })]);
		expect(rowOf(review)).toMatchObject({
			blockedBy: 'notMine',
			fields: [{ name: 'text' }, { name: 'author', after: 'Nina' }]
		});
		expect(itemsOf(review)).toEqual([]);
	});

	it('says by which day or which words none was found', () => {
		expect(rowOf(reviewed(change(), []))).toMatchObject({
			blockedBy: 'noRecord',
			instead: false,
			fields: [{ name: 'date', after: '2026-12-20' }]
		});
		const { proposals } = filed('Kino mit Lea', raw('moment_change', 'Kino -> Theater'));
		expect(rowOf(reviewed(proposals, []))?.fields).toMatchObject([
			{ name: 'title', after: 'Kino' }
		]);
	});

	it('shows the text a save found instead', () => {
		const review = reviewed(change(), [entry()]);
		const stale = unwritten(review, {
			stale: [{ key: '0', current: 'Mit Lea im Kino Rex' }],
			refused: null
		});
		expect(rowOf(stale)).toMatchObject({
			ticked: false,
			changed: true,
			expect: 'Mit Lea im Kino Rex',
			fields: [{ before: 'Mit Lea im Kino Rex', after: 'Mit Lea im Theater Rex' }]
		});
	});
});

describe('the row of a moment taken off', () => {
	const removal = () =>
		filed('Lösch den Moment von gestern mit Lea', raw('moment_remove', null, 'gestern')).proposals;

	it('waits for the tick, then sends the removal', () => {
		const review = reviewed(removal(), [entry()]);
		expect(rowOf(review)).toMatchObject({
			risk: 'removes',
			ticked: false,
			fields: [{ name: 'text', before: 'Mit Lea im Kino', after: '' }]
		});
		expect(itemsOf(review)).toEqual([]);
		expect(itemsOf(toggled(review, '0'))).toMatchObject([
			{
				expect: 'Mit Lea im Kino',
				command: { type: 'journal.remove', payload: { contactId: 'lea', entryId: 'e1' } }
			}
		]);
	});

	it('leads to the moment’s page where it holds photos', () => {
		const review = reviewed(removal(), [entry({ content: { photos: true } })]);
		expect(rowOf(review)).toMatchObject({
			blockedBy: 'hasPhotos',
			page: '/contacts/lea/journal#entry-e1'
		});
		expect(itemsOf(toggled(review, '0'))).toEqual([]);
	});
});

describe('the row of a note put right', () => {
	const cello = entry({ id: 'n1', kind: 'note', title: 'Spielt Cello', also: 'Musik' });
	const { proposals } = filed(
		'Leas Notiz: Geige statt Cello',
		raw('note_change', 'Cello -> Geige')
	);

	it('sends its title along, which the change would clear otherwise', () => {
		expect(itemsOf(reviewed(proposals, [cello]))).toMatchObject([
			{
				expect: 'Spielt Cello\nMusik',
				command: {
					type: 'note.edit',
					payload: { contactId: 'lea', noteId: 'n1', body: 'Spielt Geige', title: 'Musik' }
				}
			}
		]);
		const untitled = itemsOf(reviewed(proposals, [{ ...cello, also: null }]));
		expect(untitled).toMatchObject([
			{ expect: 'Spielt Cello\n', command: { payload: { title: null } } }
		]);
	});

	it('takes the text and the title a save found instead', () => {
		const stale = unwritten(reviewed(proposals, [cello]), {
			stale: [{ key: '0', current: 'Spielt Cello\nund singt\nKlang' }],
			refused: null
		});
		expect(rowOf(stale)?.fields).toMatchObject([
			{ before: 'Spielt Cello\nund singt', after: 'Spielt Geige\nund singt' }
		]);
		expect(itemsOf(toggled(stale, '0'))).toMatchObject([
			{ expect: 'Spielt Cello\nund singt\nKlang', command: { payload: { title: 'Klang' } } }
		]);
	});

	it('leaves the other notes it may mean as they were once a save found the picked one changed', () => {
		const loan = { ...cello, id: 'n2', title: 'Cello ist geliehen', also: null };
		const picked = chosenAs(reviewed(proposals, [cello, loan]), fieldKey('0', 'record'), 'n1');
		const stale = unwritten(picked, {
			stale: [{ key: '0', current: 'Spielt Cello gern\nMusik' }],
			refused: null
		});
		expect(rowOf(stale)?.expect).toBe('Spielt Cello gern\nMusik');
		const other = chosenAs(stale, fieldKey('0', 'record'), 'n2');
		expect(rowOf(other)?.expect).toBe('Cello ist geliehen\n');
	});
});

describe('the rows of a description and a gender', () => {
	it('are corrections, so the text is no moment of its own', () => {
		const described = filed('Beschreib Lea als Nachbarin', raw('describe', 'Nachbarin')).proposals;
		const review = reviewed(described, []);
		expect(rowsIn(review).map(({ action, risk, ticked }) => [action, risk, ticked])).toEqual([
			['description.set', 'changes', true],
			['moment', 'adds', false]
		]);
	});

	it('shows the gender in words, and one picked instead', () => {
		const { proposals } = filed('Lea ist weiblich', raw('gender_set', 'weiblich'));
		const review = reviewed(proposals, [], { gender: 'diverse' });
		const row = rowOf(review);
		expect(row && wordsOf(row)).toBe('Weiblich');
		expect(row?.fields).toMatchObject([
			{
				...{ name: 'gender', before: 'diverse', after: 'female' },
				edit: { type: 'choice', options: [{ label: 'Weiblich' }, { label: 'Männlich' }, {}] }
			}
		]);
		expect(itemsOf(chosenAs(review, fieldKey('0', 'gender'), 'male'))).toMatchObject([
			{ expect: 'diverse', command: { payload: { contactId: 'lea', gender: 'male' } } }
		]);
	});

	it('take what a save found on record instead', () => {
		const { proposals } = filed('Lea ist weiblich', raw('gender_set', 'weiblich'));
		const now = { stale: [{ key: '0', current: 'male' }], refused: null };
		expect(rowOf(unwritten(reviewed(proposals, []), now))?.expect).toBe('male');
		const described = filed('Beschreib Lea als Nachbarin', raw('describe', 'Nachbarin')).proposals;
		const other = { stale: [{ key: '0', current: 'Kollegin' }], refused: null };
		expect(rowOf(unwritten(reviewed(described, []), other))?.fields).toMatchObject([
			{ before: 'Kollegin', after: 'Nachbarin' }
		]);
	});
});
