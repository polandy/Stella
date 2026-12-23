import { describe, expect, it } from 'bun:test';
import { occasionOverview, occasionPanelOf, type OverviewGift } from './occasion-overview';

const gift = (id: string, over: Partial<OverviewGift> = {}): OverviewGift => ({
	id,
	contactId: 'tomy',
	contactName: 'Tomy',
	avatarPhotoId: null,
	title: id,
	state: 'idea',
	on: '2026-12-24',
	hasWhen: true,
	giver: { kind: 'none' },
	hiddenFromRecipient: false,
	...over
});

const overview = (gifts: readonly OverviewGift[]) =>
	occasionOverview(gifts, (contactId) => (contactId === 'ben' ? '2027-02-01' : '2026-12-24'));

describe('occasionOverview', () => {
	it('lists the occasions soonest first and the undated assigned ones last', () => {
		const groups = overview([
			gift('a', { on: '2027-03-14' }),
			gift('b', { on: null, giver: { kind: 'household' } }),
			gift('c', { on: '2026-12-24' })
		]);
		expect(groups.map((group) => group.on)).toEqual(['2026-12-24', '2027-03-14', null]);
	});

	it('an idea without a when is filed under its person’s next occasion', () => {
		const groups = overview([
			gift('a', { on: null, hasWhen: false }),
			gift('b', { on: null, hasWhen: false, contactId: 'ben', contactName: 'Ben' })
		]);
		expect(
			groups.map((group) => [group.on, group.recipients.map((r) => r.gifts.map((g) => g.id))])
		).toEqual([
			['2026-12-24', [['a']]],
			['2027-02-01', [['b']]]
		]);
		expect(groups[0]?.tally).toEqual({ done: 0, assigned: 0, free: 1 });
	});

	it('a bought gift without a when is filed there too', () => {
		const groups = overview([gift('done', { on: null, hasWhen: false, state: 'bought' })]);
		expect(groups.map((group) => [group.on, group.tally.done])).toEqual([['2026-12-24', 1]]);
	});

	it('an idea for later without a day stays out until bought', () => {
		const groups = overview([
			gift('free', { on: null }),
			gift('taken', { on: null, giver: { kind: 'household' } }),
			gift('done', { on: null, state: 'bought' })
		]);
		expect(groups.map((group) => group.on)).toEqual([null]);
		expect(groups[0]?.recipients[0]?.gifts.map((g) => g.id)).toEqual(['taken', 'done']);
	});

	it('two people on one day are listed by name', () => {
		const [group] = occasionOverview(
			[
				gift('z', { on: null, hasWhen: false, contactId: 'z', contactName: 'Zora' }),
				gift('a', { on: null, hasWhen: false, contactId: 'a', contactName: 'Anna' })
			],
			() => '2026-12-24'
		);
		expect(group?.recipients.map((r) => r.contactName)).toEqual(['Anna', 'Zora']);
	});

	it('has one block per recipient, by name, taken before free before bought', () => {
		const [group] = overview([
			gift('bought', { state: 'bought' }),
			gift('free'),
			gift('taken', { giver: { kind: 'household' } }),
			gift('ben', { contactId: 'ben', contactName: 'Ben' })
		]);
		expect(group?.recipients.map((r) => r.contactName)).toEqual(['Ben', 'Tomy']);
		expect(group?.recipients[1]?.gifts.map((g) => g.id)).toEqual(['taken', 'free', 'bought']);
	});

	it('tallies each recipient and the occasion', () => {
		const [group] = overview([
			gift('a', { giver: { kind: 'household' } }),
			gift('b'),
			gift('c', { contactId: 'ben', contactName: 'Ben', state: 'bought' })
		]);
		expect(group?.tally).toEqual({ done: 1, assigned: 1, free: 1 });
		expect(group?.recipients.map((r) => r.tally)).toEqual([
			{ done: 1, assigned: 0, free: 0 },
			{ done: 0, assigned: 1, free: 1 }
		]);
	});

	it('no gifts give no occasion', () => {
		expect(overview([])).toEqual([]);
	});
});

describe('occasionPanelOf', () => {
	it('shows the days whenever there is one', () => {
		expect(occasionPanelOf(1, 0)).toBe('days');
		expect(occasionPanelOf(2, 3)).toBe('days');
	});

	it('points to By person with open ideas and no day', () => {
		expect(occasionPanelOf(0, 1)).toBe('undated');
	});

	it('is empty only with no open gift at all', () => {
		expect(occasionPanelOf(0, 0)).toBe('empty');
	});
});
