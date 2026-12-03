import { describe, expect, test } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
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
		gifts: [],
		givenBy: [],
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
