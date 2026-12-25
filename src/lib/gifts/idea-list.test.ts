import { describe, expect, it } from 'bun:test';
import {
	christmasFrom,
	foldWaiting,
	ideaListGroups,
	nextOccasionFor,
	nextGiftDay
} from './idea-list';

const idea = (id: string, contactId: string, contactName = contactId) => ({
	id,
	contactId,
	contactName,
	avatarPhotoId: null
});

describe('christmasFrom', () => {
	it('is this year’s Christmas Eve while it is still ahead', () => {
		expect(christmasFrom('2026-10-30')).toEqual({ date: '2026-12-24', daysUntil: 55 });
	});

	it('is today on Christmas Eve', () => {
		expect(christmasFrom('2026-12-24')).toEqual({ date: '2026-12-24', daysUntil: 0 });
	});

	it('is next year’s once it has passed', () => {
		expect(christmasFrom('2026-12-25')).toEqual({ date: '2027-12-24', daysUntil: 364 });
	});
});

describe('nextOccasionFor', () => {
	const birthday = { contactId: 'hilde', kind: 'birthday', date: '2026-11-11', daysUntil: 12 };

	it('nextOccasionFor is the birthday when it comes before Christmas Eve', () => {
		expect(nextOccasionFor('hilde', [birthday], '2026-10-30')).toEqual({
			kind: 'birthday',
			date: '2026-11-11',
			daysUntil: 12
		});
	});

	it('nextOccasionFor is Christmas Eve without a birthday', () => {
		expect(nextOccasionFor('tim', [birthday], '2026-10-30')).toEqual({
			kind: 'christmas',
			date: '2026-12-24',
			daysUntil: 55
		});
	});

	it('nextOccasionFor on 24 December is today', () => {
		expect(nextOccasionFor('tim', [], '2026-12-24')).toEqual({
			kind: 'christmas',
			date: '2026-12-24',
			daysUntil: 0
		});
	});
});

describe('ideaListGroups', () => {
	const today = '2026-10-30';

	it('groups the ideas by person, in the order they arrive', () => {
		const groups = ideaListGroups(
			[idea('a', 'hilde'), idea('b', 'marco'), idea('c', 'hilde')],
			[],
			today
		);
		expect(groups.map((g) => [g.contactId, g.ideas.map((i) => i.id)])).toEqual([
			['hilde', ['a', 'c']],
			['marco', ['b']]
		]);
	});

	it('puts whoever’s next occasion comes first on top', () => {
		const groups = ideaListGroups(
			[idea('a', 'lea'), idea('b', 'marco'), idea('c', 'hilde')],
			[
				{ contactId: 'hilde', kind: 'birthday', date: '2026-11-11', daysUntil: 12 },
				{ contactId: 'marco', kind: 'birthday', date: '2026-12-02', daysUntil: 33 },
				{ contactId: 'lea', kind: 'birthday', date: '2027-01-20', daysUntil: 82 }
			],
			today
		);
		expect(groups.map((g) => [g.contactId, g.next])).toEqual([
			['hilde', { kind: 'birthday', date: '2026-11-11', daysUntil: 12 }],
			['marco', { kind: 'birthday', date: '2026-12-02', daysUntil: 33 }],
			['lea', { kind: 'christmas', date: '2026-12-24', daysUntil: 55 }]
		]);
	});

	it('falls back on Christmas without a birthday on the radar', () => {
		const [group] = ideaListGroups([idea('a', 'tim')], [], today);
		expect(group!.next).toEqual({ kind: 'christmas', date: '2026-12-24', daysUntil: 55 });
	});

	it('reads only birthdays, the first one of each person', () => {
		const [group] = ideaListGroups(
			[idea('a', 'hilde')],
			[
				{ contactId: 'hilde', kind: 'anniversary', date: '2026-11-01', daysUntil: 2 },
				{ contactId: 'hilde', kind: 'birthday', date: '2026-11-11', daysUntil: 12 },
				{ contactId: 'hilde', kind: 'birthday', date: '2026-11-20', daysUntil: 21 }
			],
			today
		);
		expect(group!.next).toEqual({ kind: 'birthday', date: '2026-11-11', daysUntil: 12 });
	});

	it('orders people sharing a day by name', () => {
		const groups = ideaListGroups([idea('a', 'z', 'Zora'), idea('b', 'a', 'Anna')], [], today);
		expect(groups.map((g) => g.contactName)).toEqual(['Anna', 'Zora']);
	});

	it('is empty without ideas', () => {
		expect(ideaListGroups([], [], today)).toEqual([]);
	});
});

describe('foldWaiting', () => {
	const next = { kind: 'christmas' as const, date: '2026-12-24', daysUntil: 55 };
	const listed = (id: string, waits: boolean) => ({
		id,
		whenState: waits ? { kind: 'waiting' as const } : null
	});
	const group = (contactId: string, ideas: ReturnType<typeof listed>[]) => ({
		contactId,
		contactName: contactId,
		avatarPhotoId: null,
		next,
		ideas
	});
	const groups = [
		group('mia', [listed('bike', true), listed('sled', false), listed('kite', true)]),
		group('tom', [listed('lego', true)])
	];

	it('hides the waiting ideas and counts them, dropping a person left without any', () => {
		const folded = foldWaiting(groups, false);
		expect(folded.hidden).toBe(3);
		expect(folded.groups.map((g) => [g.contactId, g.ideas.map((i) => i.id)])).toEqual([
			['mia', ['sled']]
		]);
	});

	it('shows them after the ideas whose time has come, hiding none', () => {
		const folded = foldWaiting(groups, true);
		expect(folded.hidden).toBe(0);
		expect(folded.groups.map((g) => g.ideas.map((i) => i.id))).toEqual([
			['sled', 'bike', 'kite'],
			['lego']
		]);
	});
});

describe('nextGiftDay (§2.25.13)', () => {
	it('is the birthday that comes before Christmas Eve', () => {
		expect(nextGiftDay('2026-11-02', '2026-10-30')).toBe('2026-11-02');
		expect(nextGiftDay('2027-03-04', '2026-12-27')).toBe('2027-03-04');
	});

	it('is Christmas Eve when that comes first, with no birthday, or once a kept one went by', () => {
		expect(nextGiftDay('2027-03-04', '2026-10-30')).toBe('2026-12-24');
		expect(nextGiftDay(null, '2026-10-30')).toBe('2026-12-24');
		expect(nextGiftDay('2026-10-29', '2026-10-30')).toBe('2026-12-24');
	});

	it('takes a birthday today', () => {
		expect(nextGiftDay('2026-10-30', '2026-10-30')).toBe('2026-10-30');
	});
});
