import { describe, expect, test } from 'bun:test';
import { revealsSurprise, type GroupHolder, type GroupHolderAfter } from './surprise-group';

const holder = (id: string, contactId: string, hidden = true): GroupHolder => ({
	id,
	contactId,
	hiddenFromRecipient: hidden
});
const stays = (h: GroupHolder): GroupHolderAfter => ({ ...h, grouped: true });
const alone = (h: GroupHolder, over: Partial<GroupHolderAfter> = {}): GroupHolderAfter => ({
	...h,
	grouped: false,
	...over
});

const mine = holder('g-m', 'c-member');
const hers = holder('g-x', 'c-x');
const his = holder('g-y', 'c-y');
const members = new Set(['c-member']);

describe('revealsSurprise', () => {
	test('nothing is revealed while the group stays as it is', () => {
		expect(revealsSurprise([mine, hers], [stays(mine), stays(hers)], members)).toBe(false);
	});

	test("the member's gift removed leaves a hidden sibling in their sight", () => {
		expect(revealsSurprise([mine, hers], [stays(hers)], members)).toBe(true);
	});

	test("the member's gift removed leaves only a sibling that was never hidden", () => {
		const open = holder('g-x', 'c-x', false);
		expect(revealsSurprise([mine, open], [stays(open)], members)).toBe(false);
	});

	test('every gift removed reveals nothing', () => {
		expect(revealsSurprise([mine, hers], [], members)).toBe(false);
	});

	test("another of the member's gifts in the group keeps the siblings from them", () => {
		const second = holder('g-m2', 'c-member');
		expect(revealsSurprise([mine, second, hers], [stays(second), stays(hers)], members)).toBe(
			false
		);
	});

	test('a sibling removed reveals nothing', () => {
		expect(revealsSurprise([mine, hers, his], [stays(mine), stays(his)], members)).toBe(false);
	});

	test('a sibling leaving the group for a third person is revealed', () => {
		expect(revealsSurprise([mine, hers], [stays(mine), alone(hers)], members)).toBe(true);
	});

	test("a sibling moved to the member's own person stays hidden from them", () => {
		expect(
			revealsSurprise([mine, hers], [stays(mine), alone(hers, { contactId: 'c-member' })], members)
		).toBe(false);
	});

	test("a sibling moved to the member's own person but no longer hidden is revealed", () => {
		const moved = alone(hers, { contactId: 'c-member', hiddenFromRecipient: false });
		expect(revealsSurprise([mine, hers], [stays(mine), moved], members)).toBe(true);
	});

	test("the member's own present passed on is not a sibling given away", () => {
		const moved = alone(mine, { contactId: 'c-z', hiddenFromRecipient: false });
		expect(revealsSurprise([mine], [moved], members)).toBe(false);
	});

	test('two members: one leaving while the other keeps a hidden gift is revealed to the first', () => {
		const other = holder('g-n', 'c-other');
		const both = new Set(['c-member', 'c-other']);
		expect(revealsSurprise([mine, other], [stays(other)], both)).toBe(true);
	});

	test('a group for no member keeps nothing from anyone', () => {
		expect(revealsSurprise([hers, his], [stays(his)], new Set())).toBe(false);
	});
});
