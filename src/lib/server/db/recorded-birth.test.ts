import { beforeEach, describe, expect, it } from 'bun:test';
import type { Database } from 'bun:sqlite';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { birthOf } from '../../when/resolve';
import type { When } from '../../when/when';
import { ContactGoneError } from '../domain/contacts/require-visible';
import { storedBirth } from '../domain/contacts/stored-birth';
import { addGiftGroup } from '../domain/gifts/gift-groups';
import { addGift, countOpenIdeas, InvalidGiftError, listOpenIdeas } from '../domain/gifts/gifts';
import { assignFromStock } from '../domain/gifts/stock-assign';
import { addPlan, InvalidPlanError } from '../domain/plans/plans';
import { fixedClock } from '../domain/testing/clock';
import { sequentialIds } from '../domain/testing/ids';
import { createServices } from '../services/app-services';
import { readShellPeople } from '../shell-people';
import { testConfig } from '../testing/test-config';
import { testDb } from '../testing/test-db';
import * as schema from './schema';

// The birth date gifts and outings count from (docs/dev/02 §2.13.2), over the real reads and server checks.

const H = 'h1';
const viewer = { id: 'u1', householdId: H };
const actor = { userId: 'u1', householdId: H };
const TODAY = '2026-12-20';
const AT_9: When = { kind: 'at_age', age: 9 };
const NEEDS_YEAR = 'An age needs their birth year, or an estimate of it.';

let db: BunSQLiteDatabase<typeof schema>;
let sqlite: Database;
const ids = sequentialIds();

/** The app's services over the one database, on `day`. */
const on = (day: string) =>
	createServices({
		config: testConfig(),
		db,
		sqlite,
		clock: fixedClock(Date.parse(`${day}T09:00:00Z`)),
		ids,
		version: '1.0.0'
	});

function person(
	id: string,
	birthDate: string | null = null,
	birthDatePrecision: 'full' | 'month_day' | 'year' | 'age' = 'full',
	over: Partial<typeof schema.contact.$inferInsert> = {}
) {
	db.insert(schema.contact)
		.values({
			id,
			householdId: H,
			createdBy: 'u1',
			displayName: id,
			...storedBirth({ birthDate, birthDatePrecision }),
			...over
		})
		.run();
}

/** An *Other birthday* the move kept beside the profile: a muted custom date, never a birthday (ADR-152). */
const otherBirthday = (contactId: string, date: string) =>
	db
		.insert(schema.importantDate)
		.values({
			id: `d-${contactId}-other`,
			contactId,
			kind: 'custom',
			label: 'Other birthday',
			date,
			remind: 0,
			createdAt: 1,
			updatedAt: 1
		})
		.run();

const idea = (contactId: string, when: When) => ({
	contactId,
	state: 'idea' as const,
	title: 'Bike',
	note: null,
	url: null,
	givenOn: null,
	occasion: null,
	when,
	visibility: 'shared' as const
});
const outing = (contactId: string, when: When) => ({
	contactId,
	title: 'Zoo',
	note: null,
	url: null,
	when,
	visibility: 'shared' as const
});

const refusal = (work: Promise<unknown>) =>
	work.then(
		() => null,
		(thrown: unknown) => thrown as Error
	);

beforeEach(() => {
	({ db, sqlite } = testDb());
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values(['u1', 'u2'].map((id) => ({ id, householdId: H, email: `${id}@x.test`, name: id })))
		.run();
	person('mia', '2019-03-14');
	otherBirthday('mia', '2018-01-01');
});

describe('the profile birthday, with an Other birthday beside it', () => {
	it('lets a gift idea wait for an age until 90 days before that birthday', async () => {
		await addGift(on(TODAY).gifts.giftDeps, actor, idea('mia', AT_9));

		// Mia turns 9 on 14 March 2028.
		const standing = async (day: string) => {
			const { giftDeps } = on(day).gifts;
			const [listed] = await listOpenIdeas(giftDeps, viewer);
			return [listed?.whenState, (await countOpenIdeas(giftDeps, viewer, ['mia'])).get('mia') ?? 0];
		};
		expect(await standing('2027-12-14')).toEqual([{ kind: 'waiting' }, 0]);
		expect(await standing('2027-12-15')).toEqual([
			{ kind: 'soon', on: '2028-03-14', approximate: false, inDays: 90 },
			1
		]);
	});

	it('lets an idea for several people include them, on their own birthday', async () => {
		person('ben', '2020-05-02');
		const { giftGroupDeps } = on(TODAY).gifts;
		const noted = await addGiftGroup(giftGroupDeps, actor, {
			title: 'Puzzle',
			note: null,
			url: null,
			when: AT_9,
			occasion: null,
			visibility: 'shared',
			recipients: [{ contactId: 'mia' }, { contactId: 'ben' }]
		});
		expect(noted.skipped).toEqual([]);

		const group = await giftGroupDeps.groups.findVisibleTo(viewer, noted.groupId);
		expect(group?.gifts.map(({ contactId, when, birth }) => ({ contactId, when, birth }))).toEqual([
			{ contactId: 'ben', when: AT_9, birth: { value: '2020-05-02', precision: 'full' } },
			{ contactId: 'mia', when: AT_9, birth: { value: '2019-03-14', precision: 'full' } }
		]);
	});

	it('is what a present from the stock is assigned for, as the age it brings', async () => {
		db.insert(schema.giftStockItem)
			.values({ id: 'kite', householdId: H, createdBy: 'u1', title: 'Kite', count: 1 })
			.run();
		const { giftDeps, stockDeps, gifts } = on(TODAY).gifts;
		await assignFromStock({ ...giftDeps, ...stockDeps }, actor, {
			stockItemId: 'kite',
			contactIds: ['mia'],
			occasion: 'birthday'
		});
		expect((await gifts.listForContactVisibleTo(viewer, 'mia')).map((g) => g.when)).toEqual([
			{ kind: 'at_age', age: 8 }
		]);
	});

	it('lets an outing be noted for an age, and Home reads the birthday with it', async () => {
		const { planDeps } = on(TODAY).plans;
		await addPlan(planDeps, actor, outing('mia', AT_9));
		const open = await planDeps.plans.listOpenVisibleTo(viewer);
		expect(open.map(({ when, birth }) => ({ when, birth }))).toEqual([
			{ when: AT_9, birth: { value: '2019-03-14', precision: 'full' } }
		]);
	});

	it('is one nobody can keep an estimate over', async () => {
		const { giftGroupDeps } = on(TODAY).gifts;
		const noted = await addGiftGroup(giftGroupDeps, actor, {
			title: 'Puzzle',
			note: null,
			url: null,
			when: AT_9,
			occasion: null,
			visibility: 'shared',
			recipients: [{ contactId: 'mia', birthYear: '2022' }]
		});
		expect(noted.giftIds).toHaveLength(1);
		const mia = await giftGroupDeps.contacts.findByIdVisibleTo(viewer, 'mia');
		expect(mia).toMatchObject({
			birthDate: '2019-03-14',
			birthYearEstimate: null,
			recordedBirth: '2019-03-14'
		});
	});

	it('keeps an age typed beside a day without a year, and ignores one beside a whole day', async () => {
		person('ben', '--05-02', 'month_day');
		person('ida', '2018-05-02');
		const { giftGroupDeps } = on(TODAY).gifts;
		const noted = await addGiftGroup(giftGroupDeps, actor, {
			title: 'Puzzle',
			note: null,
			url: null,
			when: AT_9,
			occasion: null,
			visibility: 'shared',
			recipients: [
				{ contactId: 'ben', birthYear: '2020' },
				{ contactId: 'ida', birthYear: '2020' }
			]
		});
		expect(noted.skipped).toEqual([]);
		expect(noted.giftIds).toHaveLength(2);
		const born = async (id: string) => {
			const one = await giftGroupDeps.contacts.findByIdVisibleTo(viewer, id);
			return [one?.birthDate, one?.birthYearEstimate];
		};
		expect(await born('ben')).toEqual(['--05-02', '2020']);
		expect(await born('ida')).toEqual(['2018-05-02', null]);
	});
});

describe('the birth date read for a person (§2.13.2)', () => {
	const cases: [string, () => void, ReturnType<typeof birthOf>][] = [
		['a whole day', () => person('lea', '2015-05-20'), { value: '2015-05-20', precision: 'full' }],
		[
			'a day without a year',
			() => person('lea', '--05-20', 'month_day'),
			{ value: '--05-20', precision: 'month_day' }
		],
		[
			'a day without a year keeps its day, the estimate beside it counting the age',
			() => person('lea', '--05-20', 'month_day', { birthYearEstimate: '2015' }),
			{ value: '--05-20', precision: 'month_day', estimatedYear: '2015' }
		],
		['a year alone', () => person('lea', '2015', 'year'), { value: '2015', precision: 'year' }],
		['an estimate', () => person('lea', '2015', 'age'), { value: '2015', precision: 'age' }],
		[
			'a muted birthday counts',
			() => person('lea', '2015-05-20', 'full', { birthdayMuted: 1 }),
			{ value: '2015-05-20', precision: 'full' }
		],
		[
			'never an Other birthday beside the profile',
			() => (person('lea', '2010-01-01'), otherBirthday('lea', '2015-05-20')),
			{ value: '2010-01-01', precision: 'full' }
		],
		[
			'nothing from an Other birthday alone',
			() => (person('lea'), otherBirthday('lea', '2015-05-20')),
			null
		]
	];

	it.each(cases)('%s', async (_, set, expected) => {
		set();
		const { people } = on(TODAY);
		const lea = await people.contacts.findByIdVisibleTo(viewer, 'lea');
		expect(birthOf(lea!)).toEqual(expected);
		// The list every picker reads carries the same value.
		const listed = await people.contactDirectoryDeps.directory.listVisibleTo(viewer);
		expect(listed.find((one) => one.id === 'lea')?.recordedBirth).toBe(expected?.value ?? null);
	});

	it('keeps the ages shut for a day without a year', async () => {
		person('lea', '--05-20', 'month_day');
		otherBirthday('lea', '2015-05-20');
		const { gifts, plans } = on(TODAY);
		const gift = await refusal(addGift(gifts.giftDeps, actor, idea('lea', AT_9)));
		expect(gift).toBeInstanceOf(InvalidGiftError);
		expect(gift?.message).toBe(NEEDS_YEAR);
		const plan = await refusal(addPlan(plans.planDeps, actor, outing('lea', AT_9)));
		expect(plan).toBeInstanceOf(InvalidPlanError);
		expect(plan?.message).toBe(NEEDS_YEAR);
	});

	it('reaches the pickers as the profile’s own date', async () => {
		person('lea', '2010-01-01');
		otherBirthday('lea', '2015-05-20');
		const { people } = await readShellPeople(on(TODAY).people, {
			...viewer,
			email: 'u1@x.test',
			name: 'u1',
			role: 'member',
			locale: null,
			selfContactId: null,
			blurPrivate: true
		});
		expect(people.find((one) => one.id === 'lea')).toMatchObject({
			birthDate: '2010-01-01',
			recordedBirth: '2010-01-01'
		});
	});

	it('reads a day without a year with the estimate beside it everywhere an age is placed', async () => {
		person('ben', '--03-10', 'month_day', { birthYearEstimate: '2018' });
		const born = { value: '--03-10', precision: 'month_day', estimatedYear: '2018' };
		const { gifts, giftDeps, giftGroupDeps } = on(TODAY).gifts;
		await addGift(giftDeps, actor, idea('ben', AT_9));
		const noted = await addGiftGroup(giftGroupDeps, actor, {
			title: 'Puzzle',
			note: null,
			url: null,
			when: AT_9,
			occasion: null,
			visibility: 'shared',
			recipients: [{ contactId: 'ben' }]
		});
		const { planDeps } = on(TODAY).plans;
		await addPlan(planDeps, actor, outing('ben', AT_9));

		const births = (rows: readonly { birth: unknown }[]) => rows.map((row) => row.birth);
		expect(births(await gifts.listOpenIdeaWhensVisibleTo(viewer, ['ben']))).toEqual([born, born]);
		expect(births(await gifts.listOpenIdeasVisibleTo(viewer))).toEqual([born, born]);
		expect(
			births((await giftGroupDeps.groups.findVisibleTo(viewer, noted.groupId))?.gifts ?? [])
		).toEqual([born]);
		expect(births(await planDeps.plans.listOpenVisibleTo(viewer))).toEqual([born]);
		const { people } = await readShellPeople(on(TODAY).people, {
			...viewer,
			email: 'u1@x.test',
			name: 'u1',
			role: 'member',
			locale: null,
			selfContactId: null,
			blurPrivate: true
		});
		expect(people.find((one) => one.id === 'ben')).toMatchObject({
			recordedBirth: '--03-10',
			birthYearEstimate: '2018'
		});
	});

	it('never reaches a member who may not see the person', async () => {
		person('secret', '2015-05-20', 'full', {
			visibility: 'private',
			createdBy: 'u2',
			birthYearEstimate: null
		});
		otherBirthday('secret', '2014-05-20');
		const { gifts, plans, people } = on(TODAY);
		expect(await refusal(addGift(gifts.giftDeps, actor, idea('secret', AT_9)))).toBeInstanceOf(
			ContactGoneError
		);
		expect(await refusal(addPlan(plans.planDeps, actor, outing('secret', AT_9)))).toBeInstanceOf(
			ContactGoneError
		);
		const seenBy = async (id: string) =>
			(await people.contactDirectoryDeps.directory.listVisibleTo({ id, householdId: H })).flatMap(
				(one) => (one.id === 'secret' ? [one.recordedBirth] : [])
			);
		expect(await seenBy('u1')).toEqual([]);
		expect(await seenBy('u2')).toEqual(['2015-05-20']);
	});
});
