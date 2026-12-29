import { describe, expect, it } from 'bun:test';
import {
	nearPeople,
	occasionOnTick,
	presetOccasion,
	stockPick,
	suggestedOccasion,
	type PickableItem,
	type PickPerson
} from './stock-pick';

const TODAY = '2026-12-21';

const item = (id: string, more: Partial<PickableItem> = {}): PickableItem => ({
	id,
	title: id,
	count: 1,
	free: 1,
	storedAt: null,
	ageFrom: null,
	ageTo: null,
	boughtOn: null,
	createdAt: 0,
	photoId: null,
	pieces: [],
	...more
});

const held = (contactId: string, state: 'bought' | 'given' = 'bought') => ({
	contactId,
	contactName: contactId,
	state
});

const person = (more: Partial<PickPerson> = {}): PickPerson => ({
	id: 'mia',
	recordedBirth: '2019-01-12',
	own: false,
	gone: false,
	...more
});

const pick = (
	items: PickableItem[],
	who = person(),
	given: { title: string; givenOn: string | null }[] = []
) => stockPick(items, who, given, TODAY)!;

const ids = (list: { id: string }[]) => list.map((one) => one.id);

describe('stockPick for a person', () => {
	it('lists the free items whose ages fit on the day of the occasion, then the rest', () => {
		// Six on 2027-01-12 is past Christmas Eve, so the age counts on Christmas Eve: still 7.
		const found = pick([
			item('toddler', { ageTo: 3 }),
			item('eight', { ageFrom: 8 }),
			item('new', { boughtOn: '2026-11-01' }),
			item('old', { boughtOn: '2026-01-01', ageFrom: 6 }),
			item('gone-out', { free: 0 })
		]);
		expect(ids(found.fitting)).toEqual(['old', 'new']);
		expect(ids(found.others)).toEqual(['toddler', 'eight']);
		expect(found.others.map((one) => one.fits)).toEqual([false, false]);
		expect(found.count).toBe(4);
		expect(found.empty).toBeNull();
	});

	it('keeps what does not fit into the eight of the shortlist among the rest, as fitting', () => {
		const found = pick(Array.from({ length: 10 }, (_, i) => item(`i${i}`, { createdAt: i })));
		expect(found.fitting).toHaveLength(8);
		expect(ids(found.others)).toEqual(['i8', 'i9']);
		expect(found.others.every((one) => one.fits)).toBe(true);
		expect(found.count).toBe(10);
	});

	it('marks what they were given already and lists it last', () => {
		const found = pick([item('Tractor'), item('Kite', { createdAt: 9 })], person(), [
			{ title: 'tractor', givenOn: '2025-12-24' }
		]);
		expect(found.fitting.map((one) => [one.id, one.givenOn])).toEqual([
			['Kite', null],
			['Tractor', '2025-12-24']
		]);
	});

	it('leaves out an item they hold an open piece of and names it', () => {
		const found = pick([
			item('Lego', { count: 2, pieces: [held('mia')] }),
			item('Book', { count: 2, pieces: [held('mia', 'given')] }),
			item('Candle', { count: 2, pieces: [held('ben')] })
		]);
		expect(ids(found.fitting)).toEqual(['Book', 'Candle']);
		expect(found.others).toEqual([]);
		expect(found.held).toEqual(['Lego']);
		expect(found.count).toBe(2);
	});

	it('says the line for the soonest occasion within 90 days', () => {
		expect(pick([item('a')]).line).toEqual({ occasion: 'christmas', on: '2026-12-24' });
		expect(pick([item('a')], person({ recordedBirth: '2019-12-22' })).line).toEqual({
			occasion: 'birthday',
			on: '2026-12-22'
		});
	});

	it('has no line with no occasion ahead, yet still lists what is free', () => {
		const found = stockPick(
			[item('a')],
			person({ recordedBirth: '2019-07-01' }),
			[],
			'2026-03-01'
		)!;
		expect(found.next).toBeNull();
		expect(found.line).toBeNull();
		expect(ids(found.fitting)).toEqual(['a']);
	});

	it('counts Christmas for a person without a birthday, and nothing outside its 90 days', () => {
		const who = person({ recordedBirth: null });
		expect(pick([item('a', { ageFrom: 6 })], who).line).toEqual({
			occasion: 'christmas',
			on: '2026-12-24'
		});
		expect(stockPick([item('a')], who, [], '2026-03-01')!.line).toBeNull();
	});

	it('has no line with no stock, none free, or all of it held', () => {
		expect(pick([])).toMatchObject({ line: null, count: 0, empty: 'noStock' });
		expect(pick([item('a', { free: 0 })])).toMatchObject({ line: null, empty: 'noneFree' });
		expect(pick([item('a', { pieces: [held('mia')] })])).toMatchObject({
			line: null,
			empty: 'allHeld'
		});
	});

	it('has no line on the reader’s own card, and still lists what is free there', () => {
		const found = pick([item('a')], person({ own: true }));
		expect(found.line).toBeNull();
		expect(ids(found.fitting)).toEqual(['a']);
	});

	it('is not offered at all for somebody who died or is archived', () => {
		expect(stockPick([item('a')], person({ gone: true }), [], TODAY)).toBeNull();
	});
});

describe('occasionOnTick', () => {
	it.each([
		['the first tick sets it', 0, false, 'christmas'],
		['a second tick leaves it', 1, false, 'birthday'],
		['a choice by hand stands', 0, true, 'birthday']
	])('%s', (_, picked, chosenByHand, expected) => {
		expect(occasionOnTick('birthday', { picked, chosenByHand }, 'christmas')).toBe(expected);
	});
});

describe('presetOccasion of a sheet opened on a person', () => {
	it.each([
		['the coming occasion', { occasion: 'christmas', on: '2026-12-24' }, '2019-01-12', 'christmas'],
		['their birthday with none coming', null, '2019-07-01', 'birthday'],
		['their birthday without a year', null, '--07-01', 'birthday'],
		['now without any birth date', null, null, 'now'],
		['now with an estimated year only', null, '2019', 'now']
	] as const)('is %s', (_, next, recordedBirth, expected) => {
		expect(presetOccasion(next, recordedBirth, TODAY)).toBe(expected);
	});
});

describe('nearPeople of an item', () => {
	const listed = (id: string, recordedBirth: string | null = null) => ({
		id,
		displayName: id,
		avatarPhotoId: null,
		recordedBirth
	});
	const near = (people: ReturnType<typeof listed>[], more: Partial<PickableItem> = {}) =>
		nearPeople(
			item('a', more),
			people as never,
			{ selfContactId: 'me', departed: ['gone'] },
			TODAY
		);

	it('lists the coming occasions soonest first, with the age it brings', () => {
		const found = near([listed('nameless'), listed('mia', '2019-12-22')]);
		expect(found.map((one) => [one.person.id, one.occasion, one.on, one.turns])).toEqual([
			['mia', 'birthday', '2026-12-22', 7],
			['nameless', 'christmas', '2026-12-24', null]
		]);
	});

	it('says no age for Christmas or for a birthday without a year', () => {
		const found = near([listed('a', '2019-06-01'), listed('b', '--12-22')]);
		expect(found.map((one) => one.turns)).toEqual([null, null]);
	});

	it('leaves out the reader, the departed, a holder and an age outside the item', () => {
		const found = near(
			[listed('me'), listed('gone'), listed('holder'), listed('young', '2025-01-01'), listed('ok')],
			{ ageFrom: 6, pieces: [held('holder')] }
		);
		expect(found.map((one) => one.person.id)).toEqual(['ok']);
	});

	it('is empty when nobody has an occasion within 90 days', () => {
		expect(
			nearPeople(
				item('a'),
				[listed('x', '2019-07-01')] as never,
				{ selfContactId: null, departed: [] },
				'2026-03-01'
			)
		).toEqual([]);
	});
});

describe('suggestedOccasion', () => {
	const born = person({ recordedBirth: '2019-02-14' });
	const birthday = { occasion: 'birthday', on: '2027-02-14' } as const;
	const christmas = { occasion: 'christmas', on: '2026-12-24' } as const;

	it('takes the one said when it lies within 90 days', () => {
		expect(suggestedOccasion(born, 'birthday', TODAY)).toEqual(birthday);
		expect(suggestedOccasion(born, 'christmas', TODAY)).toEqual(christmas);
		expect(suggestedOccasion(born, 'now', TODAY)).toEqual({ occasion: 'now', on: null });
	});

	it('takes the next one where none is said, or the one said is too far or not on record', () => {
		expect(suggestedOccasion(born, null, TODAY)).toEqual(christmas);
		expect(suggestedOccasion(person({ recordedBirth: '2019-07-01' }), 'birthday', TODAY)).toEqual(
			christmas
		);
		expect(suggestedOccasion(person({ recordedBirth: null }), 'birthday', TODAY)).toEqual(
			christmas
		);
	});

	it('starts as the sheet does with nothing within 90 days', () => {
		const july = '2026-07-20';
		expect(suggestedOccasion(born, 'christmas', july)).toEqual(birthday);
		expect(suggestedOccasion(person({ recordedBirth: null }), 'christmas', july)).toEqual({
			occasion: 'now',
			on: null
		});
	});
});
