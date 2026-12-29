import { describe, expect, test } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import type { UpcomingSource } from '#lib/server/domain/dates/upcoming.js';
import { giftsSection } from './gifts';
import { headSection } from './head';
import type { SectionInput } from './input';
import { planningSection } from './planning';
import { relationshipsSection } from './relationships';

const input = {
	read: {
		surnameHelp: { proposal: { kind: 'none' }, passOn: [], family: [] },
		dates: [],
		fields: [],
		homes: [],
		tags: [],
		contactCircles: [],
		circleRolesByName: {},
		stock: [],
		gifts: [],
		givenBy: [],
		dateSources: [],
		keepFrom: [],
		giftGroups: [],
		giftPlaces: [],
		recipientIsMember: false,
		memberPeople: [],
		plans: [],
		todos: [],
		relationshipTypes: [],
		family: {
			ties: [],
			tieWording: {},
			graph: { nodes: [], edges: [] },
			kinship: { derived: [], proposals: [] },
			reviewed: [],
			exclusionFacts: []
		}
	},
	ctx: { viewerId: 'u1', nameOf: () => null, nameOfAuthor: () => null },
	contact: {
		id: 'c1',
		householdId: 'h1',
		createdBy: 'u1',
		visibility: 'shared',
		birthDate: null,
		birthDatePrecision: null,
		displayName: 'Anna'
	},
	person: { householdId: 'h1', ownerId: 'u1', visibility: 'shared' },
	viewer: { id: 'u1', householdId: 'h1' },
	user: { id: 'u1', role: 'member', selfContactId: null },
	remover: { id: 'u1', householdId: 'h1', role: 'member' }
} as unknown as SectionInput;

describe('person page sections', () => {
	test('no two sections hand the page the same key', async () => {
		const t = createTranslator('en');
		const parts = [
			headSection(input, t),
			giftsSection(input),
			planningSection(input),
			await relationshipsSection(
				input,
				{ url: new URL('http://x/contacts/c1'), reviewOpen: false, proposeFor: null },
				t
			)
		];
		const keys = parts.flatMap((part) => Object.keys(part));
		expect(keys.filter((key, at) => keys.indexOf(key) !== at)).toEqual([]);
		expect(keys).toEqual(
			expect.arrayContaining(['contact', 'gifts', 'todos', 'graph', 'relationships', 'viewerId'])
		);
	});

	test('the head carries the viewer and the contact; gifts and planning start empty', () => {
		const t = createTranslator('en');
		const head = headSection(input, t);
		expect(head.contact.id).toBe('c1');
		expect(head.viewerId).toBe('u1');
		expect(head.isAdmin).toBe(false);
		const gifts = giftsSection(input);
		expect(gifts.gifts).toEqual([]);
		expect(gifts.recipientIsMember).toBe(false);
		expect(planningSection(input).todos).toEqual([]);
	});
});

describe('giftsSection: the birthday a gift with no time is filed under (§2.25.13)', () => {
	const birthday = (contactId: string, date: string): UpcomingSource => ({
		dateId: null,
		contactId,
		contactName: contactId,
		avatarPhotoId: null,
		isDeceased: false,
		kind: 'birthday',
		label: null,
		date,
		recursYearly: true,
		remind: true
	});
	const giftBirthday = (dateSources: UpcomingSource[]) =>
		giftsSection({ ...input, read: { ...input.read, dateSources } }).giftBirthday;

	// The section reads the real day, so only month and day are fixed.
	test('is this person’s next one, not another’s', () => {
		const found = giftBirthday([birthday('other', '1990-11-02'), birthday('c1', '1990-03-04')]);
		expect(found?.slice(5)).toBe('03-04');
	});

	test('is none when only others have one', () => {
		expect(giftBirthday([birthday('other', '1990-11-02')])).toBeNull();
	});
});

describe('giftsSection: what the stock offers on a card (§2.25.17)', () => {
	const item = {
		id: 's1',
		title: 'Kite',
		count: 2,
		free: 2,
		ageFrom: null,
		ageTo: null,
		boughtOn: null,
		createdAt: 0,
		pieces: []
	};
	const pickOn = (contact: Record<string, unknown>, selfContactId: string | null = null) =>
		giftsSection(
			Object.assign({}, input, {
				read: Object.assign({}, input.read, { stock: [item], gifts: [] }),
				contact: Object.assign({}, input.contact, { isDeceased: false, archivedAt: null }, contact),
				user: Object.assign({}, input.user, { selfContactId })
			})
		).stockPick;

	test('offers the free items for a living person', () => {
		expect(pickOn({})?.count).toBe(1);
	});

	test('offers nothing for somebody who died or is archived', () => {
		expect(pickOn({ isDeceased: true })).toBeNull();
		expect(pickOn({ archivedAt: 1 })).toBeNull();
	});

	test('keeps the quiet line off the reader’s own card', () => {
		expect(pickOn({}, 'c1')).toMatchObject({ line: null, count: 1 });
	});
});
