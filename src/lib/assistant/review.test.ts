import { describe, expect, it } from 'bun:test';
import type { Proposal, SortedOut } from './proposals';
import {
	allTicked,
	edited,
	isStale,
	momentPeople,
	primaryOf,
	reviewOf,
	rowsOf,
	settledAs,
	spinOffsOf,
	toggled,
	withReviewAnchor
} from './review';
import type { ComposerReading } from '../stream/composer-reading';

const proposal = (key: string, fields: Partial<Proposal>): Proposal => ({
	key,
	kind: 'gift',
	text: 'Fondue-Set',
	day: null,
	month: null,
	dateKind: null,
	given: false,
	occasion: null,
	person: { status: 'known', id: 'anna' },
	...fields
});

const sorted = (over: Partial<SortedOut> = {}): SortedOut => ({
	people: [{ status: 'known', id: 'anna' }],
	proposals: [
		proposal('0', {}),
		proposal('1', { kind: 'todo', text: 'Rezept schicken', day: '2026-12-04' })
	],
	unread: 0,
	names: { anna: 'Anna Muster' },
	...over
});

const text = 'Kaffee mit Anna, sie wünscht sich ein Fondue-Set';
const frame = (ids = ['c1', 'c2', 'c3']) => ({
	visibility: 'shared' as const,
	issuedAt: 1000,
	newId: () => ids.shift() ?? 'none'
});

describe('the rows', () => {
	it('starts with every row ticked, each savable once its person is known', () => {
		const rows = rowsOf(reviewOf(sorted(), text));
		expect(rows.map((r) => [r.key, r.ticked, r.savable])).toEqual([
			['0', true, true],
			['1', true, true]
		]);
	});

	it('cannot save a row whose person is still open, nor one whose text was emptied', () => {
		const review = edited(
			reviewOf(
				sorted({
					proposals: [
						proposal('0', { person: { status: 'open', said: 'Tom', candidateIds: [] } }),
						proposal('1', {})
					]
				}),
				text
			),
			'1',
			'   '
		);
		expect(rowsOf(review).map((r) => r.savable)).toEqual([false, false]);
	});

	it('settles an open name on every row that said it, whatever its case', () => {
		const open = (said: string) => ({
			status: 'open' as const,
			said,
			candidateIds: ['anna', 'anna-k']
		});
		const review = settledAs(
			reviewOf(
				sorted({
					people: [open('Anna')],
					proposals: [
						proposal('0', { person: open('Anna') }),
						proposal('1', { person: open('ANNA') })
					]
				}),
				text
			),
			'anna',
			'anna-k'
		);
		expect(rowsOf(review).map((r) => r.person)).toEqual([
			{ status: 'known', id: 'anna-k' },
			{ status: 'known', id: 'anna-k' }
		]);
	});

	it('unticks and ticks a row again, and ticks all at once', () => {
		const once = toggled(reviewOf(sorted(), text), '1');
		expect(rowsOf(once).map((r) => r.ticked)).toEqual([true, false]);
		expect(rowsOf(toggled(once, '1')).map((r) => r.ticked)).toEqual([true, true]);
		const none = toggled(toggled(reviewOf(sorted(), text), '0'), '1');
		expect(rowsOf(allTicked(none)).map((r) => r.ticked)).toEqual([true, true]);
	});

	it('shows an edited text in place of the model’s', () => {
		expect(rowsOf(edited(reviewOf(sorted(), text), '0', 'Raclette')).map((r) => r.text)).toEqual([
			'Raclette',
			'Rezept schicken'
		]);
	});
});

describe('the primary button', () => {
	it('takes all while every row is ticked and every person known', () => {
		expect(primaryOf(reviewOf(sorted(), text))).toEqual({ kind: 'takeAll' });
	});

	it('counts the moment and the ticked rows once one is unticked', () => {
		expect(primaryOf(toggled(reviewOf(sorted(), text), '0'))).toEqual({ kind: 'save', count: 2 });
	});

	it('counts only the rows it can save while a person is open', () => {
		const review = reviewOf(
			sorted({
				proposals: [
					proposal('0', { person: { status: 'open', said: 'Tom', candidateIds: [] } }),
					proposal('1', {}),
					proposal('2', {})
				]
			}),
			text
		);
		expect(primaryOf(review)).toEqual({ kind: 'save', count: 3 });
	});

	it('is a plain save of the moment when nothing was proposed', () => {
		expect(primaryOf(reviewOf(sorted({ proposals: [] }), text))).toEqual({
			kind: 'save',
			count: 1
		});
	});
});

describe('staleness', () => {
	it('is stale once the text changed, not for whitespace at its ends', () => {
		const review = reviewOf(sorted(), text);
		expect(isStale(review, `${text}  `)).toBe(false);
		expect(isStale(review, `${text}!`)).toBe(true);
		expect(isStale(review, '')).toBe(true);
	});
});

describe('the moment’s people', () => {
	const people = (...ids: string[]) =>
		sorted({ people: ids.map((id) => ({ status: 'known' as const, id })) });
	const everyone = () => true;

	it('goes to the first person when the text names nobody and has no anchor', () => {
		expect(
			momentPeople(reviewOf(people('anna', 'tom'), text), {
				anchorId: null,
				referenced: [],
				subjectIds: [],
				allowed: everyone
			})
		).toEqual({ anchorId: 'anna', subjectIds: ['tom'] });
	});

	it('leaves the moment with its first @ and adds the rest beside it', () => {
		expect(
			momentPeople(reviewOf(people('anna', 'tom', 'lea'), text), {
				anchorId: null,
				referenced: ['tom'],
				subjectIds: ['mia'],
				allowed: everyone
			})
		).toEqual({ anchorId: null, subjectIds: ['mia', 'anna', 'lea'] });
	});

	it('keeps the page’s anchor and never names it twice', () => {
		expect(
			momentPeople(reviewOf(people('anna', 'tom'), text), {
				anchorId: 'anna',
				referenced: [],
				subjectIds: [],
				allowed: everyone
			})
		).toEqual({ anchorId: 'anna', subjectIds: ['tom'] });
	});

	it('adds nobody the moment’s audience may not name, and nobody still open', () => {
		const review = reviewOf(
			sorted({
				people: [
					{ status: 'known', id: 'anna' },
					{ status: 'known', id: 'secret' },
					{ status: 'open', said: 'Tom', candidateIds: [] }
				]
			}),
			text
		);
		expect(
			momentPeople(review, {
				anchorId: null,
				referenced: ['lea'],
				subjectIds: [],
				allowed: (id) => id !== 'secret'
			})
		).toEqual({ anchorId: null, subjectIds: ['anna'] });
	});

	it('counts a settled name among the people', () => {
		const review = settledAs(
			reviewOf(sorted({ people: [{ status: 'open', said: 'Tom', candidateIds: [] }] }), text),
			'Tom',
			'tom-b'
		);
		expect(
			momentPeople(review, { anchorId: null, referenced: [], subjectIds: [], allowed: everyone })
		).toEqual({ anchorId: 'tom-b', subjectIds: [] });
	});
});

describe('the spin-offs', () => {
	it('makes a command of each ticked, savable row, each under a name of its own', () => {
		const review = edited(
			toggled(
				reviewOf(
					sorted({
						proposals: [
							proposal('0', {}),
							proposal('1', { kind: 'note', text: 'Zieht nach Bern' }),
							proposal('2', { person: { status: 'open', said: 'Tom', candidateIds: [] } }),
							proposal('3', { kind: 'todo', text: 'Rezept', day: '2026-12-04' })
						]
					}),
					text
				),
				'1'
			),
			'0',
			'  Raclette-Set '
		);
		expect(spinOffsOf(review, frame())).toEqual([
			{
				id: 'c1',
				issuedAt: 1000,
				type: 'gift.add',
				payload: {
					contactId: 'anna',
					state: 'idea',
					title: 'Raclette-Set',
					note: null,
					url: null,
					givenOn: null,
					occasion: null,
					when: null,
					visibility: 'shared'
				}
			},
			{
				id: 'c2',
				issuedAt: 1000,
				type: 'todo.add',
				payload: { contactId: 'anna', title: 'Rezept', dueOn: '2026-12-04', visibility: 'shared' }
			}
		]);
	});

	it('files a row under the person it was settled as', () => {
		const review = settledAs(
			reviewOf(
				sorted({
					proposals: [proposal('0', { person: { status: 'open', said: 'Tom', candidateIds: [] } })]
				}),
				text
			),
			'tom',
			'tom-b'
		);
		expect(spinOffsOf(review, frame()).map((c) => c.payload)).toEqual([
			expect.objectContaining({ contactId: 'tom-b' })
		]);
	});

	it('is nothing when every row is unticked', () => {
		const none = toggled(toggled(reviewOf(sorted(), text), '0'), '1');
		expect(spinOffsOf(none, frame())).toEqual([]);
	});
});

describe('the reading with the proposals taken', () => {
	const reading = (blocked: ComposerReading['blocked']): ComposerReading => ({
		referenced: [],
		unclear: [],
		blocked,
		canSave: blocked === null,
		saveHint: blocked === 'noPerson' ? 'mentionSomeone' : null,
		unfitSubject: null
	});

	it('lets a moment that names nobody save once the proposals give it its person', () => {
		expect(withReviewAnchor(reading('noPerson'), 'anna')).toMatchObject({
			blocked: null,
			canSave: true,
			saveHint: null
		});
	});

	it('stays blocked without that person, and for any other reason', () => {
		expect(withReviewAnchor(reading('noPerson'), null)).toMatchObject({
			blocked: 'noPerson',
			canSave: false,
			saveHint: 'mentionSomeone'
		});
		expect(withReviewAnchor(reading('unclear'), 'anna')).toMatchObject({
			blocked: 'unclear',
			canSave: false
		});
	});
});
