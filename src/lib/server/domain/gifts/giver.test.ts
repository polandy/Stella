import { beforeEach, describe, expect, it } from 'bun:test';
import { fakeKinship, fakeOwnPeople } from '../shared/idea-on-person.fixture';
import { inEnglish } from '../../../i18n/phrase';
import { markGiftBought } from './bought';
import { fakeGifts } from './gifts.fixture';
import {
	addGift,
	InvalidGiftError,
	listGiftsGivenBy,
	markGiftGiven,
	type AddGiftInput,
	type GiftDeps
} from './gifts';
import { assignGift, householdGiversOf, membersOwnPeopleOf } from './giver';

const ANDY = { userId: 'andy', householdId: 'h1' };
const JULIA = { userId: 'julia', householdId: 'h1' };
const TOMY = 'tomy';
const NAMES: Record<string, string> = { tomy: 'Tomy', sandra: 'Sandra', marco: 'Marco' };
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
	now = Date.UTC(2026, 10, 21, 9);
	counter = 0;
	deps = {
		gifts,
		ownPeople: fakeOwnPeople(own),
		kinship: fakeKinship(),
		contacts: {
			async findByIdVisibleTo(viewer, id) {
				if (id === HIDDEN && viewer.id !== 'andy') return null;
				const displayName = NAMES[id] ?? id;
				return {
					id,
					displayName,
					recordedBirth: '2018-03-14',
					birthDatePrecision: 'full'
				} as never;
			}
		},
		ids: { next: () => `gift-${++counter}` },
		clock: { now: () => now }
	};
});

async function note(fields: Partial<AddGiftInput> = {}) {
	const { giftId } = await addGift(deps, ANDY, {
		contactId: TOMY,
		state: 'idea',
		title: 'Puzzle',
		note: null,
		url: null,
		givenOn: null,
		occasion: null,
		visibility: 'shared',
		...fields
	});
	return giftId;
}

const assign = (giftId: string, fields: Partial<Parameters<typeof assignGift>[2]> = {}) =>
	assignGift(deps, JULIA, { contactId: TOMY, giftId, giver: { contactId: 'sandra' }, ...fields });

async function refusal(promise: Promise<unknown>): Promise<string> {
	try {
		await promise;
	} catch (error) {
		if (error instanceof InvalidGiftError) return inEnglish(error.phrase);
		throw error;
	}
	throw new Error('expected a refusal');
}

describe('addGift with a giver', () => {
	it('notes an idea nobody gives yet, as before givers', async () => {
		const giftId = await note();
		expect(gifts.rows.get(giftId)).toMatchObject({
			giverContactId: null,
			giverIsHousehold: false,
			giverLeftName: null
		});
	});

	it('notes an idea a person gives, or the household itself', async () => {
		const sandras = await note({ giver: { contactId: 'sandra' } });
		const ours = await note({ giver: { household: true } });
		expect(gifts.rows.get(sandras)).toMatchObject({
			giverContactId: 'sandra',
			giverName: 'Sandra'
		});
		expect(gifts.rows.get(ours)).toMatchObject({ giverContactId: null, giverIsHousehold: true });
	});

	it('records who gave a gift already given', async () => {
		const giftId = await note({
			state: 'given',
			givenOn: '2025-12-24',
			giver: { contactId: 'sandra' }
		});
		expect(gifts.rows.get(giftId)).toMatchObject({ state: 'given', giverContactId: 'sandra' });
	});

	it('names nobody on a gift received: it came from its person', async () => {
		const giftId = await note({
			state: 'received',
			givenOn: '2025-12-24',
			giver: { contactId: 'sandra' }
		});
		expect(gifts.rows.get(giftId)).toMatchObject({ giverContactId: null, giverIsHousehold: false });
	});

	it('refuses the person it is for as its giver', async () => {
		expect(await refusal(note({ giver: { contactId: TOMY } }))).toMatch(/for/i);
	});

	it('refuses a giver the author cannot see', async () => {
		const asJulia = addGift(deps, JULIA, {
			contactId: TOMY,
			state: 'idea',
			title: 'Puzzle',
			note: null,
			url: null,
			givenOn: null,
			occasion: null,
			visibility: 'shared',
			giver: { contactId: HIDDEN }
		});
		expect(await refusal(asJulia)).toMatch(/no longer/i);
	});
});

describe('several givers', () => {
	it('keeps the first as the giver and the rest beside them, in the order named', async () => {
		const giftId = await note({
			state: 'given',
			givenOn: '2025-12-24',
			giver: { contactId: 'sandra' },
			coGivers: [{ contactId: 'marco' }]
		});
		expect(gifts.rows.get(giftId)).toMatchObject({
			giverContactId: 'sandra',
			giverName: 'Sandra',
			coGivers: [{ contactId: 'marco', name: 'Marco', leftName: null }]
		});
	});

	it('lets the household give with people: *Wir* first, every person beside it', async () => {
		const giftId = await note({
			giver: { household: true },
			coGivers: [{ contactId: 'sandra' }, { contactId: 'marco' }]
		});
		expect(gifts.rows.get(giftId)).toMatchObject({
			giverContactId: null,
			giverIsHousehold: true,
			coGivers: [{ contactId: 'sandra' }, { contactId: 'marco' }]
		});
	});

	it('moves the household up when it is named after a person', async () => {
		const giftId = await note({
			giver: { contactId: 'sandra' },
			coGivers: [{ household: true }]
		});
		expect(gifts.rows.get(giftId)).toMatchObject({
			giverContactId: null,
			giverIsHousehold: true,
			coGivers: [{ contactId: 'sandra' }]
		});
	});

	it('names a person once, however often they are chosen', async () => {
		const giftId = await note({
			giver: { contactId: 'sandra' },
			coGivers: [{ contactId: 'sandra' }, { contactId: 'marco' }]
		});
		expect(gifts.rows.get(giftId)).toMatchObject({
			giverContactId: 'sandra',
			coGivers: [{ contactId: 'marco' }]
		});
	});

	it('refuses the person it is for, or one the author cannot see, among them', async () => {
		expect(
			await refusal(note({ giver: { contactId: 'sandra' }, coGivers: [{ contactId: TOMY }] }))
		).toMatch(/for/i);
		const asJulia = addGift(deps, JULIA, {
			contactId: TOMY,
			state: 'idea',
			title: 'Puzzle',
			note: null,
			url: null,
			givenOn: null,
			occasion: null,
			visibility: 'shared',
			giver: { contactId: 'sandra' },
			coGivers: [{ contactId: HIDDEN }]
		});
		expect(await refusal(asJulia)).toMatch(/no longer/i);
	});

	it('names nobody on a gift received', async () => {
		const giftId = await note({
			state: 'received',
			givenOn: '2025-12-24',
			giver: { contactId: 'sandra' },
			coGivers: [{ contactId: 'marco' }]
		});
		expect(gifts.rows.get(giftId)).toMatchObject({ giverContactId: null, coGivers: [] });
	});

	it('is replaced whole when the gift is given to others, or freed', async () => {
		const giftId = await note({
			giver: { contactId: 'sandra' },
			coGivers: [{ contactId: 'marco' }]
		});
		await assign(giftId, { giver: { contactId: 'marco' } });
		expect(gifts.rows.get(giftId)).toMatchObject({ giverContactId: 'marco', coGivers: [] });
		await assign(giftId, { giver: { contactId: 'sandra' }, coGivers: [{ contactId: 'marco' }] });
		await assign(giftId, { giver: null });
		expect(gifts.rows.get(giftId)).toMatchObject({ giverContactId: null, coGivers: [] });
	});
});

describe('assignGift', () => {
	it('gives anyone’s open idea to a person, keeping its when', async () => {
		const giftId = await note({ when: { kind: 'on_date', on: '2026-12-24' } });
		now += 1000;
		await assign(giftId);
		expect(gifts.rows.get(giftId)).toMatchObject({
			state: 'idea',
			giverContactId: 'sandra',
			giverName: 'Sandra',
			when: { kind: 'on_date', on: '2026-12-24' },
			updatedAt: now
		});
	});

	it('moves it to another giver, to the household, and frees it again', async () => {
		const giftId = await note({ giver: { contactId: 'sandra' } });
		await assign(giftId, { giver: { contactId: 'marco' } });
		expect(gifts.rows.get(giftId)).toMatchObject({ giverContactId: 'marco' });
		await assign(giftId, { giver: { household: true } });
		expect(gifts.rows.get(giftId)).toMatchObject({ giverContactId: null, giverIsHousehold: true });
		await assign(giftId, { giver: null });
		expect(gifts.rows.get(giftId)).toMatchObject({ giverContactId: null, giverIsHousehold: false });
	});

	it('clears the name a deleted giver left once someone else gives it', async () => {
		const giftId = await note();
		gifts.rows.set(giftId, { ...gifts.rows.get(giftId)!, giverLeftName: 'Ruth' });
		await assign(giftId);
		expect(gifts.rows.get(giftId)).toMatchObject({ giverLeftName: null, giverContactId: 'sandra' });
	});

	it('sets the occasion it is meant for, checked like any when', async () => {
		const giftId = await note();
		await assign(giftId, { when: { kind: 'christmas_at_age', age: 9 } });
		expect(gifts.rows.get(giftId)?.when).toEqual({ kind: 'christmas_at_age', age: 9 });
		expect(gifts.rows.get(giftId)?.whenCheckedOn).toBe('2026-11-21');
		expect(
			await refusal(assign(giftId, { when: { kind: 'on_date', on: '2020-01-01' } }))
		).toBeTruthy();
	});

	it('gives a bought gift too', async () => {
		const giftId = await note();
		await markGiftBought(deps, JULIA, { contactId: TOMY, giftId, bought: true });
		await assign(giftId);
		expect(gifts.rows.get(giftId)).toMatchObject({ state: 'bought', giverContactId: 'sandra' });
	});

	it('refuses a gift already given', async () => {
		const giftId = await note();
		await markGiftGiven(deps, ANDY, {
			contactId: TOMY,
			giftId,
			givenOn: '2026-11-20',
			occasion: null
		});
		expect(await refusal(assign(giftId))).toMatch(/already/i);
	});

	it('lets only its author keep it from the member it is for', async () => {
		own.set(TOMY, 'tomy-member');
		const giftId = await note();
		await assign(giftId, { hiddenFromRecipient: true });
		expect(gifts.rows.get(giftId)?.hiddenFromRecipient).toBe(false);
		await assignGift(deps, ANDY, {
			contactId: TOMY,
			giftId,
			giver: { contactId: 'sandra' },
			hiddenFromRecipient: true
		});
		expect(gifts.rows.get(giftId)?.hiddenFromRecipient).toBe(true);
	});
});

describe('assignGift by a member who may not see every giver', () => {
	/** Andy's idea with its givers, stored as Julia reads it: the private one without a name. */
	async function ideaBy(first: string, second?: string) {
		const giftId = await note({
			giver: { contactId: first },
			coGivers: second ? [{ contactId: second }] : []
		});
		const gift = gifts.rows.get(giftId)!;
		gifts.rows.set(giftId, {
			...gift,
			giverName: first === HIDDEN ? null : gift.giverName,
			coGivers: gift.coGivers.map((c) => (c.contactId === HIDDEN ? { ...c, name: null } : c))
		});
		return giftId;
	}
	const giversOf = (giftId: string) => {
		const { giverContactId, giverIsHousehold, coGivers } = gifts.rows.get(giftId)!;
		return [giverIsHousehold ? 'us' : giverContactId, ...coGivers.map((c) => c.contactId)];
	};

	it('keeps the unseen co-giver when only the occasion changes', async () => {
		const giftId = await ideaBy('sandra', HIDDEN);
		await assign(giftId, { when: { kind: 'on_date', on: '2026-12-24' } });
		expect(giversOf(giftId)).toEqual(['sandra', HIDDEN]);
		expect(gifts.rows.get(giftId)?.when).toEqual({ kind: 'on_date', on: '2026-12-24' });
	});

	it('keeps an unseen first giver, behind those chosen', async () => {
		const giftId = await ideaBy(HIDDEN, 'sandra');
		await assign(giftId);
		expect(giversOf(giftId)).toEqual(['sandra', HIDDEN]);
	});

	it('replaces the givers it could see, and keeps the unseen one beside the new', async () => {
		const giftId = await ideaBy('sandra', HIDDEN);
		await assign(giftId, { giver: { contactId: 'marco' } });
		expect(giversOf(giftId)).toEqual(['marco', HIDDEN]);
		await assign(giftId, { giver: { household: true } });
		expect(giversOf(giftId)).toEqual(['us', HIDDEN]);
	});

	it('frees the gift of everyone, the unseen giver too', async () => {
		const giftId = await ideaBy('sandra', HIDDEN);
		await assign(giftId, { giver: null });
		expect(giversOf(giftId)).toEqual([null]);
	});
});

describe('membersOwnPeopleOf', () => {
	it('lists the people the members are, for the giver suggestions', async () => {
		own.set('andy-self', 'andy');
		own.set('julia-self', 'julia');
		expect(await membersOwnPeopleOf(deps, JULIA)).toEqual(['andy-self', 'julia-self']);
	});
});

describe('householdGiversOf', () => {
	it('names the members’ own people the viewer may see, leaving out one out of view', async () => {
		own.set('tomy', 'andy');
		own.set(HIDDEN, 'andy');
		own.set('sandra', 'julia');
		expect(await householdGiversOf(deps, { id: 'julia', householdId: 'h1' })).toEqual([
			{ id: 'tomy', name: 'Tomy', hint: null },
			{ id: 'sandra', name: 'Sandra', hint: null }
		]);
		expect((await householdGiversOf(deps, { id: 'andy', householdId: 'h1' })).length).toBe(3);
	});

	it('names nobody when no member has an own person', async () => {
		expect(await householdGiversOf(deps, { id: 'julia', householdId: 'h1' })).toEqual([]);
	});
});

const ANDY_VIEWER = { id: 'andy', householdId: 'h1' };
const JULIA_VIEWER = { id: 'julia', householdId: 'h1' };

describe('listGiftsGivenBy', () => {
	it('lists what a person gives, a child too, to anyone', async () => {
		await note({ contactId: 'sandra', title: 'Candle', giver: { contactId: TOMY } });
		await note({ contactId: 'marco', title: 'Card', giver: { contactId: TOMY } });
		await note({ contactId: TOMY, title: 'Not his', giver: { contactId: 'sandra' } });

		const gives = await listGiftsGivenBy(deps, ANDY_VIEWER, TOMY);
		expect(gives.map((g) => g.title).sort()).toEqual(['Candle', 'Card']);
	});

	it('keeps a gift hidden from its recipient hidden from them in the giver’s list', async () => {
		own.set('sandra', 'julia');
		await note({
			contactId: 'sandra',
			title: 'Candle',
			giver: { contactId: TOMY },
			hiddenFromRecipient: true
		});

		expect(await listGiftsGivenBy(deps, JULIA_VIEWER, TOMY)).toEqual([]);
		expect((await listGiftsGivenBy(deps, ANDY_VIEWER, TOMY)).map((g) => g.title)).toEqual([
			'Candle'
		]);
	});
});
