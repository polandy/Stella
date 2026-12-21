import { describe, expect, it } from 'bun:test';
import * as v from 'valibot';
import {
	GiftAddSchema,
	GiftAssignSchema,
	GiftEditSchema,
	GiftGroupAddSchema,
	GiftMarkBoughtSchema
} from './gift-todo-payloads';

// What a gift command may carry about when the idea is for (docs/dev/02 §2.25.8).

const added = {
	contactId: 'hilde',
	state: 'idea',
	title: 'Teapot',
	note: null,
	url: null,
	givenOn: null,
	occasion: null,
	visibility: 'shared'
};

const edited = { ...added, giftId: 'g-1' };

describe('a gift command and its value (§2.25.16)', () => {
	it('still takes a command written before values existed, as none', () => {
		expect(v.parse(GiftAddSchema, { ...added }).value).toBeUndefined();
	});

	it('takes a whole number, zero, or null to clear it', () => {
		for (const value of [45, 0, null]) {
			expect(v.parse(GiftEditSchema, { ...edited, value }).value).toBe(value);
		}
	});

	it('refuses a fraction, a negative, a string and a number past nine digits', () => {
		for (const value of [12.5, -3, '45', 1_000_000_000]) {
			expect(v.safeParse(GiftAddSchema, { ...added, value }).success).toBe(false);
		}
	});
});

describe('a gift command and its when', () => {
	it('still takes a command written before whens existed', () => {
		expect(v.parse(GiftAddSchema, added).when).toBeUndefined();
		expect(v.parse(GiftEditSchema, { ...added, giftId: 'g-1' }).when).toBeUndefined();
	});

	it('carries a when, and refuses a malformed one', () => {
		const when = { kind: 'at_age' as const, age: 18 };
		expect(v.parse(GiftAddSchema, { ...added, when }).when).toEqual(when);
		expect(
			v.safeParse(GiftEditSchema, { ...added, giftId: 'g-1', when: { kind: 'at_age' } }).success
		).toBe(false);
		const christmas = { kind: 'christmas_at_age' as const, age: 6 };
		expect(v.parse(GiftAddSchema, { ...added, when: christmas }).when).toEqual(christmas);
	});
});

describe('a gift command and whom it is kept from (docs/dev/02 §2.25.10)', () => {
	it('still takes a command written before surprises existed: nobody is left out', () => {
		expect(v.parse(GiftAddSchema, added).hiddenFromRecipient).toBeUndefined();
		expect(
			v.parse(GiftEditSchema, { ...added, giftId: 'g-1' }).hiddenFromRecipient
		).toBeUndefined();
	});

	it('carries the choice, and refuses anything but a yes or no', () => {
		expect(
			v.parse(GiftAddSchema, { ...added, hiddenFromRecipient: true }).hiddenFromRecipient
		).toBe(true);
		expect(v.safeParse(GiftAddSchema, { ...added, hiddenFromRecipient: 'yes' }).success).toBe(
			false
		);
	});

	it('adds no gift as already bought: that is only ever reached from an idea', () => {
		expect(v.safeParse(GiftAddSchema, { ...added, state: 'bought' }).success).toBe(false);
	});
});

describe('a gift and who gives it (docs/dev/02 §2.25.12)', () => {
	it('still takes a command written before givers existed: nobody, so *us*', () => {
		expect(v.parse(GiftAddSchema, added).giver).toBeUndefined();
	});

	it('carries a person or the household, and refuses anything else', () => {
		expect(v.parse(GiftAddSchema, { ...added, giver: { contactId: 'sandra' } }).giver).toEqual({
			contactId: 'sandra'
		});
		expect(v.parse(GiftAddSchema, { ...added, giver: { household: true } }).giver).toEqual({
			household: true
		});
		expect(v.safeParse(GiftAddSchema, { ...added, giver: { household: false } }).success).toBe(
			false
		);
		expect(v.safeParse(GiftAddSchema, { ...added, giver: 'Sandra' }).success).toBe(false);
	});

	it('carries those giving beside the first, or none: an older command has none', () => {
		const together = [{ contactId: 'marco' }, { household: true as const }];
		expect(
			v.parse(GiftAddSchema, { ...added, giver: { contactId: 'sandra' }, coGivers: together })
				.coGivers
		).toEqual(together);
		expect(v.parse(GiftAddSchema, added).coGivers).toBeUndefined();
		expect(v.safeParse(GiftAddSchema, { ...added, coGivers: [null] }).success).toBe(false);
		const assigned = { contactId: 'hilde', giftId: 'g-1', giver: { contactId: 'sandra' } };
		expect(v.parse(GiftAssignSchema, { ...assigned, coGivers: together }).coGivers).toEqual(
			together
		);
	});

	it('assigns a giver, or frees the gift with none; the when and the surprise are optional', () => {
		const freed = { contactId: 'hilde', giftId: 'g-1', giver: null };
		expect(v.parse(GiftAssignSchema, freed)).toEqual(freed);
		const full = {
			...freed,
			giver: { contactId: 'sandra' },
			when: { kind: 'christmas_at_age' as const, age: 6 },
			hiddenFromRecipient: true
		};
		expect(v.parse(GiftAssignSchema, full)).toEqual(full);
		expect(v.safeParse(GiftAssignSchema, { contactId: 'hilde', giftId: 'g-1' }).success).toBe(
			false
		);
	});
});

describe('a gift marked bought, or not bought after all', () => {
	it('may carry where it waits and, for its author, whether it is kept from its person', () => {
		const marked = {
			contactId: 'hilde',
			giftId: 'g-1',
			bought: true,
			storedAt: 'attic, box 3',
			hiddenFromRecipient: true
		};
		expect(v.parse(GiftMarkBoughtSchema, marked)).toEqual(marked);
		expect(v.parse(GiftMarkBoughtSchema, { ...marked, storedAt: null }).storedAt).toBeNull();
	});

	it('may carry what it cost, a whole number; absent on a command from before', () => {
		const marked = { contactId: 'hilde', giftId: 'g-1', bought: true };
		expect(v.parse(GiftMarkBoughtSchema, marked).value).toBeUndefined();
		for (const value of [45, 0, null])
			expect(v.parse(GiftMarkBoughtSchema, { ...marked, value }).value).toBe(value);
		for (const value of [12.5, -3, '45', 1_000_000_000])
			expect(v.safeParse(GiftMarkBoughtSchema, { ...marked, value }).success).toBe(false);
	});

	it('says which way, and nothing else', () => {
		const marked = { contactId: 'hilde', giftId: 'g-1', bought: true };
		expect(v.parse(GiftMarkBoughtSchema, marked)).toEqual(marked);
		expect(v.safeParse(GiftMarkBoughtSchema, { contactId: 'hilde', giftId: 'g-1' }).success).toBe(
			false
		);
	});
});

describe('one idea for several people (docs/dev/02 §2.25.11)', () => {
	const several = {
		title: 'Puzzle',
		when: { kind: 'at_age', age: 5 },
		recipients: [{ contactId: 'mia' }, { contactId: 'emma', when: null }]
	};

	it('carries each person, with a when of their own or none, and an estimated birth year', () => {
		const parsed = v.parse(GiftGroupAddSchema, {
			...several,
			recipients: [...several.recipients, { contactId: 'noah', birthYear: '2022' }]
		});
		expect(parsed).toMatchObject({ note: null, url: null, occasion: null, visibility: 'shared' });
		expect(parsed.recipients).toEqual([
			{ contactId: 'mia' },
			{ contactId: 'emma', when: null },
			{ contactId: 'noah', birthYear: '2022' }
		]);
	});

	it('refuses nobody, a nameless person, and a birth year that is not one', () => {
		const refused = (payload: object) =>
			v.safeParse(GiftGroupAddSchema, { ...several, ...payload }).success;
		expect(refused({ recipients: [] })).toBe(false);
		expect(refused({ recipients: [{ contactId: '' }] })).toBe(false);
		expect(refused({ recipients: [{ contactId: 'noah', birthYear: 'about 2020' }] })).toBe(false);
		expect(refused({ when: { kind: 'in_month', on: '2027-01' } })).toBe(false);
	});
});
