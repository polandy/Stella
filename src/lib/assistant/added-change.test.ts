import { describe, expect, it } from 'bun:test';
import type { Picks } from './person-change';
import { NO_ITEM } from './person-proposals';
import type { AddedKind, Proposal, RecordChangeKind } from './proposals';
import { addedChange, recordChange } from './record-change';
import type { RecordEntry } from './records';

const picksOf = (
	text: Record<string, string> = {},
	choice: Record<string, string> = {}
): Picks => ({
	contactId: 'oskar',
	text: (name) => text[name],
	choice: (name) => choice[name],
	day: undefined
});
const proposal = (
	kind: AddedKind | RecordChangeKind,
	text: string,
	over: Partial<Proposal> = {}
): Proposal => ({
	...NO_ITEM,
	kind,
	text,
	day: '2026-10-02',
	key: '0',
	person: { status: 'known', id: 'oskar' },
	dated: null,
	...over
});
const logged = (text: string, picks = picksOf()) =>
	addedChange('contactLog', proposal('contactLog', text), 'oskar', picks);
const stocked = (text: string, picks = picksOf()) =>
	addedChange('stock', proposal('stock', text), '', picks);

describe('addedChange of a log entry', () => {
	it('takes its kind from the words and sends the day', () => {
		expect(logged('telefoniert').command).toMatchObject({
			type: 'interaction.log',
			payload: { kind: 'call', happenedAt: '2026-10-02', title: 'telefoniert' }
		});
	});

	it('waits for the kind when no word tells it, until one is picked', () => {
		expect(logged('Umzug')).toMatchObject({ blocked: 'chooseKind', command: null });
		expect(logged('Umzug', picksOf({}, { logKind: 'met' })).command).toMatchObject({
			payload: { kind: 'met' }
		});
	});
});

describe('addedChange of a present for the stock', () => {
	it('reads the count from the title and leaves place and value empty', () => {
		expect(stocked('3 Lego-Sets').command).toMatchObject({
			payload: { title: 'Lego-Sets', count: 3, storedAt: null, value: null }
		});
	});

	it.each<[Record<string, string>, string]>([
		[{ count: '0' }, 'badCount'],
		[{ count: '100' }, 'badCount'],
		[{ count: 'two' }, 'badCount'],
		[{ value: '1.5' }, 'badValue'],
		[{ title: ' ' }, 'empty']
	])('refuses %p', (text, blocked) => {
		expect(stocked('Kerze', picksOf(text))).toMatchObject({ blocked, command: null });
	});

	it('takes a count of 99', () => {
		expect(stocked('Kerze', picksOf({ count: '99' })).command).toMatchObject({
			payload: { count: 99 }
		});
	});
});

const item = (
	content: NonNullable<RecordEntry['content']>,
	kind: RecordEntry['kind'] = 'stock'
) => ({
	id: 'r1',
	title: 'Puzzle',
	kind,
	stage: 'open' as const,
	notedOn: '2026-10-03',
	doneOn: null,
	mine: true,
	author: null,
	also: null,
	content
});
const changed = (
	kind: RecordChangeKind,
	entry: RecordEntry,
	over: Partial<Proposal> = {},
	picks = picksOf()
) =>
	recordChange(
		kind,
		proposal(kind, 'Puzzle', { found: { oskar: [entry] }, day: null, ...over }),
		'oskar',
		picks
	);

describe('recordChange of a piece handed out', () => {
	const free = { free: 1, held: false, born: true };

	it.each<[NonNullable<RecordEntry['content']>, string]>([
		[{ ...free, free: 0 }, 'noneFree'],
		[{ ...free, held: true }, 'holdsOne']
	])('is blocked with %p', (content, blocked) => {
		expect(changed('stockGive', item(content))).toMatchObject({ blocked, command: null });
	});

	it('needs a birthday on record only for the birthday', () => {
		const unborn = item({ ...free, born: false });
		expect(changed('stockGive', unborn, { occasion: 'birthday' }).blocked).toBe('noBirthday');
		expect(changed('stockGive', unborn).command).toMatchObject({
			type: 'stock.assign',
			payload: { contactIds: ['oskar'], occasion: 'now' }
		});
	});
});

describe('recordChange of an outing booked', () => {
	const outing = (booked: boolean) =>
		item({ when: { kind: 'on_date', on: '2027-05-01' }, booked }, 'plan');

	it('books it as it stands when no other day is said', () => {
		const change = changed('planBook', outing(false));
		expect([change.command?.type, change.then]).toEqual(['plan.book', undefined]);
	});

	it('moves it first, then books it, when another day is said', () => {
		const change = changed('planBook', outing(false), { day: '2027-06-01' });
		expect([change.command?.type, change.then?.type]).toEqual(['plan.edit', 'plan.book']);
	});

	it('only moves one booked already, and says so when nothing moves', () => {
		const moved = changed('planBook', outing(true), { day: '2027-06-01' });
		expect([moved.command?.type, moved.then]).toEqual(['plan.edit', undefined]);
		expect(changed('planBook', outing(true)).blocked).toBe('onRecord');
	});
});

it('lets a log entry’s title stay empty, not a stock item’s', () => {
	const titleOf = (change: ReturnType<typeof logged>) =>
		change.fields.find((one) => one.name === 'title')?.edit;
	expect(titleOf(logged('telefoniert'))).toEqual({ type: 'text', optional: true });
	expect(titleOf(stocked('Zelt'))).toEqual({ type: 'text' });
});
