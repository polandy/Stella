import { describe, expect, it } from 'bun:test';
import type { Viewer } from '../../access/visibility';
import { NOTHING_FOUND, search, type MomentHit, type SearchRepository } from './search';

const viewer: Viewer = { id: 'u', householdId: 'h' };

const moment: MomentHit = {
	entryId: 'j1',
	title: null,
	body: 'Up the hill #Hike',
	visibility: 'shared',
	entryDate: '2026-10-12',
	contactId: 'c1',
	contactName: 'Hans',
	otherNames: []
};

function fakeRepo() {
	const calls: string[] = [];
	const repo: SearchRepository = {
		searchContacts: async (_v, q) => {
			calls.push(`contacts:${q}`);
			return [
				{
					id: 'c1',
					displayName: 'Hans',
					description: null,
					avatarPhotoId: null,
					formerName: null,
					jobTitle: null,
					company: null
				},
				{
					id: 'c2',
					displayName: 'Franziska Abab',
					description: null,
					avatarPhotoId: null,
					formerName: 'Widmer',
					jobTitle: null,
					company: null
				},
				{
					id: 'c3',
					displayName: 'Anna Meier',
					description: null,
					avatarPhotoId: null,
					formerName: null,
					jobTitle: 'Laborantin',
					company: 'Roche'
				}
			];
		},
		searchNotes: async (_v, q) => {
			calls.push(`notes:${q}`);
			return [];
		},
		searchGifts: async (_v, q) => {
			calls.push(`gifts:${q}`);
			return [
				{
					giftId: 'g1',
					title: 'Fotobuch',
					state: 'given',
					givenOn: '2025-12-24',
					visibility: 'shared',
					hiddenFromPerson: false,
					contactId: 'c1',
					contactName: 'Hans'
				}
			];
		},
		searchTodos: async (_v, q) => {
			calls.push(`todos:${q}`);
			return [
				{
					todoId: 't1',
					title: 'Reifen',
					done: false,
					doneOn: null,
					visibility: 'shared',
					contactId: 'c1',
					contactName: 'Hans'
				}
			];
		},
		searchPlans: async (_v, q) => {
			calls.push(`plans:${q}`);
			return [
				{
					planId: 'p1',
					title: 'Zoo',
					done: false,
					doneOn: null,
					visibility: 'shared',
					hiddenFromPerson: false,
					contactId: 'c1',
					contactName: 'Hans'
				}
			];
		},
		searchStock: async (_v, q) => {
			calls.push(`stock:${q}`);
			return [
				{
					stockItemId: 's1',
					title: 'Kite',
					free: 2,
					storedAt: 'Attic',
					description: null,
					ageFrom: null,
					ageTo: null,
					visibility: 'shared'
				}
			];
		},
		searchMoments: async (_v, q) => {
			calls.push(`moments:${q}`);
			return [moment];
		},
		searchMomentsByTag: async (_v, key) => {
			calls.push(`tag:${key}`);
			return [moment];
		}
	};
	return { repo, calls };
}

describe('search', () => {
	it('returns empty results without touching the index for a blank query', async () => {
		const f = fakeRepo();
		const results = await search({ search: f.repo }, viewer, '   ');
		expect(results).toEqual(NOTHING_FOUND);
		expect(f.calls).toEqual([]);
	});

	it('queries contacts, notes, gifts, moments, to-dos, outing ideas and the stock with the derived FTS query', async () => {
		const f = fakeRepo();
		const results = await search({ search: f.repo }, viewer, 'Hans');
		expect(f.calls).toEqual([
			'contacts:hans*',
			'notes:hans*',
			'gifts:hans*',
			'moments:hans*',
			'todos:hans*',
			'plans:hans*',
			'stock:hans*'
		]);
		expect(results.stock.map((s) => s.stockItemId)).toEqual(['s1']);
		expect(results.todos.map((t) => t.todoId)).toEqual(['t1']);
		expect(results.plans.map((p) => p.planId)).toEqual(['p1']);
		expect(results.contacts[0]?.displayName).toBe('Hans');
		expect(results.gifts.map((g) => g.giftId)).toEqual(['g1']);
		expect(results.moments.map((m) => m.entryId)).toEqual(['j1']);
		expect(results.tag).toBeNull();
	});

	it('asks for one #tag alone: only the moments carrying it, by its key', async () => {
		const f = fakeRepo();
		const results = await search({ search: f.repo }, viewer, ' #Hike ');
		expect(f.calls).toEqual(['tag:hike']);
		expect(results).toEqual({ ...NOTHING_FOUND, moments: [moment], tag: 'hike' });
	});

	it('reads a #tag among other words as words', async () => {
		const f = fakeRepo();
		await search({ search: f.repo }, viewer, '#hike lake');
		expect(f.calls).toContain('moments:hike* lake*');
	});

	it('says who was found by their former name rather than the name they are shown by', async () => {
		const f = fakeRepo();
		const results = await search({ search: f.repo }, viewer, 'widmer');
		expect(results.contacts.map((c) => [c.id, c.formerly])).toEqual([
			['c1', null],
			['c2', 'Widmer'],
			['c3', null]
		]);
	});

	it('says who was found by their job rather than by a name or the description', async () => {
		const f = fakeRepo();
		const byCompany = await search({ search: f.repo }, viewer, 'roche');
		const byName = await search({ search: f.repo }, viewer, 'anna');
		expect(byCompany.contacts.map((c) => [c.id, c.foundByJob])).toEqual([
			['c1', false],
			['c2', false],
			['c3', true]
		]);
		expect(byName.contacts.find((c) => c.id === 'c3')?.foundByJob).toBe(false);
	});
});
