import { beforeEach, describe, expect, it } from 'bun:test';
import type { PartialDate } from '../../../dates/partial-date';
import { inEnglish, phrase } from '../../../i18n/phrase';
import {
	addToGiftGroup,
	assignGiftGroupGiver,
	detachFromGiftGroup,
	dissolveGiftGroup,
	editGiftGroup,
	markGiftGroupBought,
	removeOpenOfGiftGroup
} from './gift-group-follow-up';
import type { GiftGroup, GiftGroupDeps, GroupWrite } from './gift-groups';
import { NO_GIVER, GiftGoneError, InvalidGiftError, type Gift } from './gifts';

// Following up one idea for several people (docs/dev/02 §2.25.11); today is 2026-11-18.

const ANDY = { userId: 'andy', householdId: 'h1' };
const born = (value: string): PartialDate => ({ value, precision: 'full' });
const BIRTHS: Record<string, PartialDate | null> = {
	mia: born('2022-01-20'),
	ben: born('2022-08-02'),
	lea: born('2023-12-28'),
	emma: born('2019-05-10'),
	finn: born('2024-02-29'),
	noah: null,
	andy: born('1985-04-02')
};
const NOW = Date.UTC(2026, 10, 18, 9);

let group: GiftGroup | null;
let gifts: Map<string, Gift>;
let writes: GroupWrite[];
let years: { contactId: string; year: string | null }[];
let deps: GiftGroupDeps;
let counter: number;
/** Whose own person is whose: the person's id to the member. */
let members: Record<string, string>;
/** The gifts the acting member may not see. */
let unseen: Set<string>;

const giftFor = (contactId: string, over: Partial<Gift> = {}): Gift => ({
	id: `g-${contactId}`,
	...NO_GIVER,
	storedAt: null,
	value: null,
	stockItemId: null,
	contactId,
	createdBy: 'andy',
	visibility: 'shared',
	hiddenFromRecipient: false,
	state: 'idea',
	title: 'Puzzle',
	note: null,
	url: null,
	givenOn: null,
	occasion: null,
	when: { kind: 'at_age', age: 5 },
	whenCheckedOn: null,
	groupId: 'gg',
	createdAt: 1,
	updatedAt: 1,
	...over
});

beforeEach(() => {
	counter = 0;
	members = { andy: 'andy' };
	unseen = new Set();
	writes = [];
	years = [];
	group = {
		id: 'gg',
		householdId: 'h1',
		createdBy: 'andy',
		title: 'Puzzle',
		note: null,
		url: null,
		when: { kind: 'at_age', age: 5 },
		occasion: 'birthday',
		visibility: 'shared',
		hiddenFromRecipients: false,
		createdAt: 1,
		updatedAt: 1
	};
	gifts = new Map(
		[
			giftFor('mia', { state: 'given', givenOn: '2027-01-20', when: null }),
			giftFor('ben'),
			giftFor('lea', { state: 'bought' })
		].map((g) => [g.id, g])
	);
	deps = {
		groups: {
			async insert() {},
			async findVisibleTo(_viewer, id) {
				if (!group || id !== group.id) return null;
				const inGroup = [...gifts.values()].filter(
					(g) => g.groupId === group?.id && !unseen.has(g.id)
				);
				return {
					group,
					gifts: inGroup.map((g) => ({
						...g,
						contactName: g.contactId,
						birth: BIRTHS[g.contactId] ?? null
					}))
				};
			},
			async listVisibleTo() {
				return [];
			},
			async listForContactVisibleTo() {
				return [];
			},
			async listRecipientsOf(householdId, groupId) {
				if (householdId !== group?.householdId) return [];
				return [...gifts.values()].filter((g) => g.groupId === groupId);
			},
			async write(change) {
				writes.push(change);
				if (change.group) group = change.group;
				for (const g of [...(change.insert ?? []), ...(change.update ?? [])]) gifts.set(g.id, g);
				for (const id of change.remove ?? []) gifts.delete(id);
				for (const id of change.release ?? []) {
					const g = gifts.get(id);
					if (g) gifts.set(id, { ...g, groupId: null });
				}
			}
		},
		ownPeople: {
			async memberWhoseOwnPerson(_household, contactId) {
				return members[contactId] ?? null;
			}
		},
		contacts: {
			async findByIdVisibleTo(_viewer, id) {
				if (!(id in BIRTHS)) return null;
				const birth = BIRTHS[id];
				return {
					id,
					displayName: id,
					birthDate: birth?.value ?? null,
					recordedBirth: birth?.value ?? null,
					birthDatePrecision: birth?.precision ?? 'full'
				} as never;
			}
		},
		birthYears: {
			async setBirthYear(_viewer, contactId, year) {
				years.push({ contactId, year });
				return true;
			}
		},
		ids: { next: () => `id-${++counter}` },
		clock: { now: () => NOW }
	};
});

async function refusal(promise: Promise<unknown>): Promise<string> {
	try {
		await promise;
	} catch (error) {
		if (error instanceof InvalidGiftError) return inEnglish(error.phrase);
		throw error;
	}
	throw new Error('expected a refusal');
}

const open = () =>
	[...gifts.values()]
		.filter((g) => g.groupId === 'gg' && (g.state === 'idea' || g.state === 'bought'))
		.map((g) => g.contactId)
		.sort();

describe('adding someone to a group', () => {
	it('gives them the group’s when, title and visibility, worked out for them', async () => {
		const result = await addToGiftGroup(deps, ANDY, {
			groupId: 'gg',
			recipients: [{ contactId: 'finn' }]
		});
		expect(result).toEqual({ groupId: 'gg', giftIds: ['id-1'], skipped: [] });
		expect(gifts.get('id-1')).toMatchObject({
			contactId: 'finn',
			groupId: 'gg',
			title: 'Puzzle',
			state: 'idea',
			visibility: 'shared',
			when: { kind: 'at_age', age: 5 }
		});
	});

	it('leaves out whom it no longer fits and who already has it open, and names the first', async () => {
		const result = await addToGiftGroup(deps, ANDY, {
			groupId: 'gg',
			recipients: [{ contactId: 'ben' }, { contactId: 'emma' }, { contactId: 'finn' }]
		});
		expect(result.skipped).toEqual([{ contactId: 'emma', problem: 'birthdayPassed' }]);
		expect(open()).toEqual(['ben', 'finn', 'lea']);
	});

	it('takes an estimated birth year and keeps it on the person', async () => {
		await addToGiftGroup(deps, ANDY, {
			groupId: 'gg',
			recipients: [{ contactId: 'noah', birthYear: '2023' }]
		});
		expect(years).toEqual([{ contactId: 'noah', year: '2023' }]);
	});

	it('keeps a surprise for everyone in it, and refuses one for the author’s own person', async () => {
		group = { ...group!, hiddenFromRecipients: true };
		await addToGiftGroup(deps, ANDY, { groupId: 'gg', recipients: [{ contactId: 'finn' }] });
		expect(gifts.get('id-1')?.hiddenFromRecipient).toBe(true);
		expect(
			await refusal(
				addToGiftGroup(deps, ANDY, {
					groupId: 'gg',
					recipients: [{ contactId: 'andy', when: null }]
				})
			)
		).toContain('from yourself');
	});

	it('refuses when it fits nobody, and answers gone for a group not seen', async () => {
		expect(
			await refusal(
				addToGiftGroup(deps, ANDY, { groupId: 'gg', recipients: [{ contactId: 'emma' }] })
			)
		).toBeTruthy();
		await expect(
			addToGiftGroup(deps, ANDY, { groupId: 'nope', recipients: [{ contactId: 'finn' }] })
		).rejects.toBeInstanceOf(GiftGoneError);
	});
});

describe('changing a group', () => {
	it('rewrites the group and every open gift, and leaves the one given as it was given', async () => {
		const result = await editGiftGroup(deps, ANDY, {
			groupId: 'gg',
			title: 'Puzzle, 60 pieces',
			note: 'blue box',
			url: null
		});
		expect(result).toEqual({ groupId: 'gg', giftIds: ['g-ben', 'g-lea'], kept: [] });
		expect(group?.title).toBe('Puzzle, 60 pieces');
		expect(gifts.get('g-ben')).toMatchObject({ title: 'Puzzle, 60 pieces', note: 'blue box' });
		expect(gifts.get('g-lea')?.title).toBe('Puzzle, 60 pieces');
		expect(gifts.get('g-mia')?.title).toBe('Puzzle');
	});

	it('times each open idea anew, and keeps the old time where the new one does not fit (D6)', async () => {
		gifts.set('g-emma', giftFor('emma', { when: null }));
		const result = await editGiftGroup(deps, ANDY, {
			groupId: 'gg',
			title: 'Puzzle',
			note: null,
			url: null,
			when: { kind: 'christmas_at_age', age: 6 }
		});
		expect(result.kept).toEqual(['emma']);
		expect(group?.when).toEqual({ kind: 'christmas_at_age', age: 6 });
		expect(gifts.get('g-ben')).toMatchObject({
			when: { kind: 'christmas_at_age', age: 6 },
			whenCheckedOn: '2026-11-18'
		});
		expect(gifts.get('g-emma')?.when).toBeNull();
		// A bought one keeps the time it was bought for.
		expect(gifts.get('g-lea')?.when).toEqual({ kind: 'at_age', age: 5 });
	});

	it('changes only one person’s gift when asked, and leaves the group as noted', async () => {
		await editGiftGroup(deps, ANDY, {
			groupId: 'gg',
			giftId: 'g-ben',
			title: 'Puzzle in blue',
			note: null,
			url: null,
			when: null
		});
		expect(gifts.get('g-ben')).toMatchObject({ title: 'Puzzle in blue', when: null });
		expect(gifts.get('g-lea')?.title).toBe('Puzzle');
		expect(group?.title).toBe('Puzzle');
	});

	it('refuses a time that does not fit the one, and a gift already given', async () => {
		expect(
			await refusal(
				editGiftGroup(deps, ANDY, {
					groupId: 'gg',
					giftId: 'g-ben',
					title: 'Puzzle',
					note: null,
					url: null,
					when: { kind: 'at_age', age: 3 }
				})
			)
		).toBeTruthy();
		expect(
			await refusal(
				editGiftGroup(deps, ANDY, {
					groupId: 'gg',
					giftId: 'g-mia',
					title: 'Puzzle',
					note: null,
					url: null
				})
			)
		).toContain('already');
		expect(
			await refusal(editGiftGroup(deps, ANDY, { groupId: 'gg', title: ' ', note: null, url: null }))
		).toBeTruthy();
	});
});

describe('the whole group at once', () => {
	it('marks every open idea bought, and only those', async () => {
		gifts.set('g-finn', giftFor('finn'));
		const result = await markGiftGroupBought(deps, ANDY, { groupId: 'gg' });
		expect(result.giftIds).toEqual(['g-ben', 'g-finn']);
		expect(gifts.get('g-ben')?.state).toBe('bought');
		expect(gifts.get('g-mia')?.state).toBe('given');
	});

	it('removes the open gifts and keeps the given one', async () => {
		await removeOpenOfGiftGroup(deps, ANDY, { groupId: 'gg' });
		expect([...gifts.keys()]).toEqual(['g-mia']);
	});

	it('lets every gift go on alone', async () => {
		const result = await dissolveGiftGroup(deps, ANDY, { groupId: 'gg' });
		expect(result.giftIds).toEqual(['g-mia', 'g-ben', 'g-lea']);
		expect([...gifts.values()].every((g) => g.groupId === null)).toBe(true);
	});

	it('lets one gift go on alone, and answers gone for one not in it', async () => {
		await detachFromGiftGroup(deps, ANDY, { groupId: 'gg', giftId: 'g-ben' });
		expect(gifts.get('g-ben')?.groupId).toBeNull();
		expect(gifts.get('g-lea')?.groupId).toBe('gg');
		await expect(
			detachFromGiftGroup(deps, ANDY, { groupId: 'gg', giftId: 'g-ben' })
		).rejects.toBeInstanceOf(GiftGoneError);
	});
});

describe('a surprise for a member stays in its group (§2.25.11)', () => {
	const KEPT =
		'This is a surprise for a member of the household. On their own, the other gifts would give it away.';
	/** The group's gifts, each hidden, for these people. */
	const surpriseFor = (...ids: string[]) => {
		group = { ...group!, hiddenFromRecipients: true };
		gifts = new Map(
			ids.map((id) => [`g-${id}`, giftFor(id, { hiddenFromRecipient: true })] as const)
		);
	};
	const dissolve = () => dissolveGiftGroup(deps, ANDY, { groupId: 'gg' });
	const detach = (id: string) => detachFromGiftGroup(deps, ANDY, { groupId: 'gg', giftId: id });

	it('refuses to dissolve it, or to detach the member’s gift or another’s', async () => {
		surpriseFor('mia', 'emma');
		members.mia = 'julia';
		expect(await refusal(dissolve())).toBe(KEPT);
		expect(await refusal(detach('g-emma'))).toBe(KEPT);
		expect(await refusal(detach('g-mia'))).toBe(KEPT);
		expect(writes).toEqual([]);
	});

	it('refuses too where single gifts of a shared group were made surprises', async () => {
		gifts = new Map(
			['mia', 'ben'].map((id) => [`g-${id}`, giftFor(id, { hiddenFromRecipient: true })])
		);
		members = { mia: 'julia', ben: 'tom' };
		expect(await refusal(dissolve())).toBe(KEPT);
	});

	it('refuses the member it is for, who sees only their own gift, made no surprise', async () => {
		surpriseFor('mia', 'andy');
		gifts.set('g-andy', giftFor('andy'));
		unseen.add('g-mia');
		expect(await refusal(dissolve())).toBe(KEPT);
		expect(await refusal(detach('g-andy'))).toBe(KEPT);
		expect(writes).toEqual([]);
	});

	it('refuses where the member’s own gift is one the actor may not see', async () => {
		surpriseFor('mia', 'emma');
		members.mia = 'julia';
		unseen.add('g-mia');
		expect(await refusal(dissolve())).toBe(KEPT);
		expect(await refusal(detach('g-emma'))).toBe(KEPT);
	});

	it('lets a surprise nobody in the household is kept from go on alone', async () => {
		surpriseFor('mia', 'emma');
		await detach('g-emma');
		await dissolve();
		expect([...gifts.values()].map((g) => g.groupId)).toEqual([null, null]);
	});

	it('lets a shared group with a member in it go on alone: they see its gifts already', async () => {
		members.ben = 'julia';
		await dissolve();
		expect([...gifts.values()].map((g) => g.groupId)).toEqual([null, null, null]);
	});

	it('lets the member’s own gift go when it is the last: no other could give it away', async () => {
		surpriseFor('mia');
		members.mia = 'julia';
		await dissolve();
		expect(gifts.get('g-mia')).toMatchObject({ groupId: null, hiddenFromRecipient: true });
	});

	const removeOpen = () => removeOpenOfGiftGroup(deps, ANDY, { groupId: 'gg' });

	it('refuses to remove the open gifts where a given hidden one would stay without the member’s', async () => {
		surpriseFor('mia', 'emma');
		members.mia = 'julia';
		gifts.set(
			'g-emma',
			giftFor('emma', { state: 'given', givenOn: '2026-05-10', hiddenFromRecipient: true })
		);
		expect(await refusal(removeOpen())).toBe(KEPT);
		expect(writes).toEqual([]);
	});

	it('removes the open gifts where none stays behind, or the member’s own stays', async () => {
		surpriseFor('mia', 'emma');
		members.mia = 'julia';
		gifts.set(
			'g-mia',
			giftFor('mia', { state: 'given', givenOn: '2026-01-20', hiddenFromRecipient: true })
		);
		await removeOpen();
		expect([...gifts.keys()]).toEqual(['g-mia']);
		surpriseFor('mia', 'emma');
		await removeOpen();
		expect(gifts.size).toBe(0);
	});
});

describe('setting who gives all open gifts of a group', () => {
	const assign = (over: Partial<Parameters<typeof assignGiftGroupGiver>[2]> = {}) =>
		assignGiftGroupGiver(deps, ANDY, {
			groupId: 'gg',
			giver: { contactId: 'emma' },
			...over
		});
	const giverOfGift = (contactId: string) => gifts.get(`g-${contactId}`)?.giverContactId;
	const set = (...more: Gift[]) => {
		for (const g of more) gifts.set(g.id, g);
	};

	it('sets it on the open ideas, leaving the given, the bought and those somebody gives', async () => {
		set(
			giftFor('finn'),
			giftFor('emma', { id: 'g-taken', giverContactId: 'andy', giverName: 'andy' }),
			giftFor('noah', { giverIsHousehold: true }),
			giftFor('andy', { giverLeftName: 'Ruth' })
		);
		const answer = await assign({ coGivers: [{ household: true }] });
		expect(answer.giftIds.sort()).toEqual(['g-ben', 'g-finn']);
		expect(gifts.get('g-ben')).toMatchObject({
			giverContactId: null,
			giverIsHousehold: true,
			coGivers: [{ contactId: 'emma', name: 'emma', leftName: null }],
			updatedAt: NOW
		});
		expect(gifts.get('g-mia')?.updatedAt).toBe(1);
		expect(gifts.get('g-lea')?.updatedAt).toBe(1);
		expect(giverOfGift('emma')).toBeUndefined();
		expect(gifts.get('g-taken')?.giverContactId).toBe('andy');
		expect(gifts.get('g-andy')?.giverContactId).toBeNull();
		expect(writes).toHaveLength(1);
	});

	it('leaves a gift somebody the member cannot see is giving', async () => {
		set(giftFor('finn', { giverContactId: 'secret', giverName: null }));
		expect((await assign()).giftIds).toEqual(['g-ben']);
		expect(giverOfGift('finn')).toBe('secret');
	});

	it('touches no gift out of the member’s view', async () => {
		set(giftFor('finn'));
		unseen.add('g-finn');
		expect((await assign()).giftIds).toEqual(['g-ben']);
		expect(gifts.get('g-finn')?.updatedAt).toBe(1);
	});

	it.each([
		['one of those still open', { giver: { contactId: 'ben' } }],
		['one of them beside another', { coGivers: [{ contactId: 'ben' }] }]
	])('changes nothing where the giver is %s', async (_, over) => {
		set(giftFor('finn'));
		expect(await refusal(assign(over))).toBe(inEnglish(phrase('errors.gift.giverIsRecipient')));
		expect(writes).toEqual([]);
	});

	it('lets one whose gift is not open give to the others', async () => {
		await assign({ giver: { contactId: 'mia' } });
		expect(giverOfGift('ben')).toBe('mia');
	});

	it('refuses a giver out of view', async () => {
		expect(await refusal(assign({ giver: { contactId: 'stranger' } }))).toBe(
			inEnglish(phrase('errors.gift.giverGone'))
		);
		expect(writes).toEqual([]);
	});

	it('refuses when no gift is waiting for a giver', async () => {
		gifts.delete('g-ben');
		expect(await refusal(assign())).toBe(inEnglish(phrase('errors.giftGroup.noneToGive')));
		expect(writes).toEqual([]);
	});

	it('is gone for a member who sees none of it', async () => {
		unseen = new Set(gifts.keys());
		group = null;
		await expect(assign()).rejects.toBeInstanceOf(GiftGoneError);
	});

	it('keeps every idea it sets from the members it is for, so no sibling’s card tells them', async () => {
		members = { andy: 'andy', ben: 'mama' };
		set(giftFor('finn'));
		await assign({ hiddenFromRecipient: true });
		expect(gifts.get('g-ben')?.hiddenFromRecipient).toBe(true);
		expect(gifts.get('g-finn')?.hiddenFromRecipient).toBe(true);
		expect(gifts.get('g-lea')?.hiddenFromRecipient).toBe(false);
	});

	it('keeps one added afterwards from them too, or that card would tell', async () => {
		members = { andy: 'andy', ben: 'mama' };
		await assign({ hiddenFromRecipient: true });
		await addToGiftGroup(deps, ANDY, { groupId: 'gg', recipients: [{ contactId: 'mia' }] });
		const added = [...gifts.values()].find((g) => g.contactId === 'mia' && g.state === 'idea');
		expect(added?.hiddenFromRecipient).toBe(true);
	});

	it.each([
		['the box is unticked', { ben: 'mama' }, { hiddenFromRecipient: false }],
		['nobody asked', { ben: 'mama' }, {}],
		['none of them is another member’s own', {}, { hiddenFromRecipient: true }]
	])('leaves what the group notes where %s', async (_, own, over) => {
		members = own;
		await assign(over);
		expect(group?.hiddenFromRecipients).toBe(false);
	});

	it('hides nothing where none of those set is another member’s own', async () => {
		members = { andy: 'andy', lea: 'mama' };
		set(giftFor('finn'));
		await assign({ hiddenFromRecipient: true });
		expect(gifts.get('g-ben')?.hiddenFromRecipient).toBe(false);
		expect(gifts.get('g-finn')?.hiddenFromRecipient).toBe(false);
	});

	it('never keeps the member’s own gift from them', async () => {
		members = { ben: 'andy' };
		await assign({ hiddenFromRecipient: true });
		expect(gifts.get('g-ben')?.hiddenFromRecipient).toBe(false);
		expect(giverOfGift('ben')).toBe('emma');
	});

	it('leaves the surprise as it was when not asked, or asked by another than its author', async () => {
		members = { ben: 'mama' };
		set(giftFor('ben', { hiddenFromRecipient: true }));
		await assign();
		expect(gifts.get('g-ben')?.hiddenFromRecipient).toBe(true);
		set(giftFor('ben', { createdBy: 'julia', hiddenFromRecipient: true }));
		await assign({ hiddenFromRecipient: false });
		expect(gifts.get('g-ben')?.hiddenFromRecipient).toBe(true);
	});
});
