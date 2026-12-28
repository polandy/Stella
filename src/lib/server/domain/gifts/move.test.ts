import { beforeEach, describe, expect, it } from 'bun:test';
import { fakeKinship, fakeOwnPeople } from '../shared/idea-on-person.fixture';
import { inEnglish } from '../../../i18n/phrase';
import { markGiftBought } from './bought';
import { fakeGifts } from './gifts.fixture';
import {
	addGift,
	GiftGoneError,
	InvalidGiftError,
	type AddGiftInput,
	type GiftDeps
} from './gifts';
import { moveGift } from './move';

const ANDY = { userId: 'andy', householdId: 'h1' };
const JULIA = { userId: 'julia', householdId: 'h1' };
const HILDE = 'hilde';
// Andy's private contact, out of Julia's view.
const HIDDEN = 'secret';

let gifts: ReturnType<typeof fakeGifts>;
let deps: GiftDeps;
let own: Map<string, string>;
let now: number;
let counter: number;

beforeEach(() => {
	own = new Map();
	gifts = fakeGifts(() => null, own);
	now = Date.UTC(2026, 11, 13, 9);
	counter = 0;
	deps = {
		gifts,
		ownPeople: fakeOwnPeople(own),
		kinship: fakeKinship(),
		contacts: {
			async findByIdVisibleTo(viewer, id) {
				if (id === HIDDEN && viewer.id !== 'andy') return null;
				return {
					id,
					displayName: id,
					recordedBirth: '2018-03-14',
					birthDatePrecision: 'full'
				} as never;
			}
		},
		ids: { next: () => `gift-${++counter}` },
		clock: { now: () => now }
	};
});

async function bought(fields: Partial<AddGiftInput> = {}) {
	const { giftId } = await addGift(deps, ANDY, {
		contactId: HILDE,
		state: 'idea',
		title: 'Scarf',
		note: null,
		url: null,
		givenOn: null,
		occasion: null,
		visibility: 'shared',
		...fields
	});
	await markGiftBought(deps, ANDY, {
		contactId: fields.contactId ?? HILDE,
		giftId,
		bought: true,
		storedAt: 'Hall cupboard'
	});
	return giftId;
}

async function refusal(promise: Promise<unknown>): Promise<string> {
	try {
		await promise;
	} catch (error) {
		if (error instanceof InvalidGiftError) return inEnglish(error.phrase);
		throw error;
	}
	throw new Error('expected a refusal');
}

describe('moveGift out of a surprise for several (§2.25.11)', () => {
	const KEPT =
		'This is a surprise for a member of the household. On their own, the other gifts would give it away.';

	/** Two bought gifts of one surprise, for Julia's own person and for Hilde. */
	async function surprise() {
		own.set('julia-self', 'julia');
		const hers = await bought({ contactId: 'julia-self' });
		const theirs = await bought();
		for (const id of [hers, theirs])
			gifts.rows.set(id, { ...gifts.rows.get(id)!, groupId: 'gg', hiddenFromRecipient: true });
		return { hers, theirs };
	}

	it('refuses to pass on the member’s gift, or a sibling to a third person', async () => {
		const { hers, theirs } = await surprise();
		expect(
			await refusal(moveGift(deps, ANDY, { contactId: 'julia-self', giftId: hers, to: 'tomy' }))
		).toBe(KEPT);
		expect(
			await refusal(moveGift(deps, ANDY, { contactId: HILDE, giftId: theirs, to: 'tomy' }))
		).toBe(KEPT);
		expect(gifts.rows.get(theirs)).toMatchObject({ contactId: HILDE, groupId: 'gg' });
	});

	it('passes a sibling to the member it is kept from, who still does not see it', async () => {
		const { theirs } = await surprise();
		await moveGift(deps, ANDY, { contactId: HILDE, giftId: theirs, to: 'julia-self' });
		expect(gifts.rows.get(theirs)).toMatchObject({
			contactId: 'julia-self',
			hiddenFromRecipient: true,
			groupId: null
		});
	});
});

describe('moveGift — Für jemand anderen… (D22)', () => {
	it('hands a bought gift to another person, still bought, with its place, giver and value', async () => {
		const giftId = await bought({ giver: { household: true }, value: 40 });
		now += 1000;
		await moveGift(deps, JULIA, { contactId: HILDE, giftId, to: 'tomy' });
		expect(gifts.rows.get(giftId)).toMatchObject({
			contactId: 'tomy',
			state: 'bought',
			title: 'Scarf',
			storedAt: 'Hall cupboard',
			giverIsHousehold: true,
			value: 40,
			updatedAt: now
		});
	});

	it('keeps a when that is a day or a month, and drops one counted from the first person’s age', async () => {
		const onDay = await bought({ when: { kind: 'on_date', on: '2026-12-24' } });
		const atAge = await bought({ when: { kind: 'at_age', age: 10 } });
		await moveGift(deps, ANDY, { contactId: HILDE, giftId: onDay, to: 'tomy' });
		await moveGift(deps, ANDY, { contactId: HILDE, giftId: atAge, to: 'tomy' });
		expect(gifts.rows.get(onDay)?.when).toEqual({ kind: 'on_date', on: '2026-12-24' });
		expect(gifts.rows.get(atAge)?.when).toBeNull();
	});

	it('leaves the idea it was noted with for several', async () => {
		const giftId = await bought();
		gifts.rows.set(giftId, { ...gifts.rows.get(giftId)!, groupId: 'group-1' });
		await moveGift(deps, ANDY, { contactId: HILDE, giftId, to: 'tomy' });
		expect(gifts.rows.get(giftId)?.groupId).toBeNull();
	});

	it('keeps it from the new person when they are another member’s own person, and only then', async () => {
		own.set('julia-self', 'julia');
		const toMember = await bought();
		const toOther = await bought({ hiddenFromRecipient: false });
		await moveGift(deps, ANDY, { contactId: HILDE, giftId: toMember, to: 'julia-self' });
		await moveGift(deps, ANDY, { contactId: HILDE, giftId: toOther, to: 'tomy' });
		expect(gifts.rows.get(toMember)?.hiddenFromRecipient).toBe(true);
		expect(gifts.rows.get(toOther)?.hiddenFromRecipient).toBe(false);
	});

	it('does not keep it from the mover’s own person, nor keep a private gift', async () => {
		own.set('andy-self', 'andy');
		own.set('julia-self', 'julia');
		const toSelf = await bought();
		const priv = await bought({ visibility: 'private' });
		await moveGift(deps, ANDY, { contactId: HILDE, giftId: toSelf, to: 'andy-self' });
		await moveGift(deps, ANDY, { contactId: HILDE, giftId: priv, to: 'julia-self' });
		expect(gifts.rows.get(toSelf)?.hiddenFromRecipient).toBe(false);
		expect(gifts.rows.get(priv)?.hiddenFromRecipient).toBe(false);
	});

	it('moves only a bought gift', async () => {
		const { giftId: idea } = await addGift(deps, ANDY, {
			contactId: HILDE,
			state: 'idea',
			title: 'Book',
			note: null,
			url: null,
			givenOn: null,
			occasion: null,
			visibility: 'shared'
		});
		expect(
			await refusal(moveGift(deps, ANDY, { contactId: HILDE, giftId: idea, to: 'tomy' }))
		).toBe('Only a bought gift can go to someone else.');
		expect(gifts.rows.get(idea)?.contactId).toBe(HILDE);
	});

	it('refuses the person it is already for', async () => {
		const giftId = await bought();
		expect(await refusal(moveGift(deps, ANDY, { contactId: HILDE, giftId, to: HILDE }))).toBe(
			'The gift is already for them.'
		);
	});

	it('refuses one of its own givers', async () => {
		const giftId = await bought({ giver: { contactId: 'sandra' } });
		expect(await refusal(moveGift(deps, ANDY, { contactId: HILDE, giftId, to: 'sandra' }))).toBe(
			'A gift cannot come from the person it is for.'
		);
		expect(gifts.rows.get(giftId)?.contactId).toBe(HILDE);
	});

	it('refuses a person out of the mover’s view, and keeps the gift where it was', async () => {
		const giftId = await bought();
		expect(await refusal(moveGift(deps, JULIA, { contactId: HILDE, giftId, to: HIDDEN }))).toBe(
			'That person is no longer here — choose someone else.'
		);
		expect(gifts.rows.get(giftId)?.contactId).toBe(HILDE);
	});

	it('refuses a gift the mover cannot see', async () => {
		const giftId = await bought({ visibility: 'private' });
		await expect(moveGift(deps, JULIA, { contactId: HILDE, giftId, to: 'tomy' })).rejects.toThrow(
			GiftGoneError
		);
	});
});
