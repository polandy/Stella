import { describe, expect, it } from 'bun:test';
import type { Viewer } from '#lib/server/access/visibility.js';
import type {
	GiftHit,
	MomentHit,
	SearchRepository,
	TodoHit
} from '#lib/server/domain/search/search.js';
import { routeEvent } from '#lib/server/testing/index.js';
import { GET } from './+server';
import type { RequestEvent } from './$types';

// The finder's quick hits are the search page's results, cut to three of a kind (docs/dev/02 §2.9).

const gift = (n: number, over: Partial<GiftHit> = {}): GiftHit => ({
	giftId: `g${n}`,
	title: `Kettle ${n}`,
	state: 'idea',
	givenOn: null,
	visibility: 'shared',
	hiddenFromPerson: false,
	contactId: 'c1',
	contactName: 'Hans Muster',
	...over
});
const todo = (
	id: string,
	visibility: 'shared' | 'private',
	owner: string
): TodoHit & { owner: string } => ({
	todoId: id,
	title: 'Kettle repair',
	done: false,
	doneOn: null,
	visibility,
	contactId: 'c1',
	contactName: 'Hans Muster',
	owner
});
const moment = (body: string, id = 'j1', over: Partial<MomentHit> = {}): MomentHit => ({
	entryId: id,
	title: null,
	body,
	visibility: 'shared',
	entryDate: '2050-06-10',
	contactId: 'c1',
	contactName: 'Hans Muster',
	otherNames: [],
	...over
});

function repo(
	over: { gifts?: GiftHit[]; todos?: (TodoHit & { owner: string })[]; moments?: MomentHit[] } = {}
): SearchRepository {
	return {
		searchContacts: async () => [],
		searchNotes: async () => [],
		searchGifts: async () => over.gifts ?? [],
		searchMoments: async () => over.moments ?? [],
		searchTodos: async (viewer: Viewer) =>
			(over.todos ?? []).filter((t) => t.visibility === 'shared' || t.owner === viewer.id),
		searchPlans: async () => [],
		searchStock: async () => [],
		searchMomentsByTag: async () => []
	};
}

const ask = async (q: string, search: SearchRepository, user?: null, locale?: 'en' | 'de') => {
	const event = routeEvent<RequestEvent>({
		services: {
			household: { searchDeps: { search } },
			people: {
				contactNameDeps: {
					contactNames: {
						listNamesAmongVisibleTo: async () => [],
						listBrowsableNamesAmong: async () => []
					}
				}
			}
		},
		url: `/search/quick?q=${encodeURIComponent(q)}`,
		...(user === null ? { user: null } : {}),
		...(locale ? { locale } : {})
	});
	return GET(event);
};

describe('GET /search/quick', () => {
	it('one letter returns three empty lists', async () => {
		const res = await ask('k', repo({ gifts: [gift(1)] }));
		expect(await res.json()).toEqual({ gifts: [], todos: [], moments: [] });
		expect(res.headers.get('cache-control')).toBe('no-store');
	});

	it('a title match returns the gift with its line', async () => {
		const res = await ask('kettle', repo({ gifts: [gift(1)] }));
		expect((await res.json()).gifts).toEqual([
			{
				id: 'g1',
				href: '/contacts/c1#section-gifts',
				title: 'Kettle 1',
				line: 'Gift for Hans · Idea'
			}
		]);
	});

	it('says the line in the member’s language', async () => {
		const res = await ask('kettle', repo({ gifts: [gift(1)] }), undefined, 'de');
		expect((await res.json()).gifts[0].line).toBe('Geschenk für Hans · Idee');
	});

	it('more than three gifts return three', async () => {
		const gifts = [1, 2, 3, 4, 5].map((n) => gift(n));
		const res = await ask('kettle', repo({ gifts }));
		expect((await res.json()).gifts.map((g: { id: string }) => g.id)).toEqual(['g1', 'g2', 'g3']);
	});

	it('names a to-do by its person and a moment by its day, cutting a long text', async () => {
		const long = 'x'.repeat(100);
		const res = await ask(
			'kettle',
			repo({ todos: [todo('t1', 'shared', 'u1')], moments: [moment(long)] })
		);
		const body = await res.json();
		expect(body.todos).toEqual([
			{ id: 't1', href: '/contacts/c1#section-todos', title: 'Kettle repair', line: 'To-do · Hans' }
		]);
		expect(body.moments[0].title).toBe(`${'x'.repeat(70)}…`);
		expect(body.moments[0].line).toBe('10 June 2050');
		expect(body.moments[0].href).toBe('/contacts/c1/journal#entry-j1');
	});

	it('more than three to-dos and moments return three each', async () => {
		const todos = [1, 2, 3, 4].map((n) => todo(`t${n}`, 'shared', 'u1'));
		const moments = [1, 2, 3, 4].map((n) => moment(`Text ${n}`, `j${n}`));
		const body = await (await ask('kettle', repo({ todos, moments }))).json();
		expect(body.todos.map((t: { id: string }) => t.id)).toEqual(['t1', 't2', 't3']);
		expect(body.moments.map((m: { id: string }) => m.id)).toEqual(['j1', 'j2', 'j3']);
	});

	it('the viewer’s own private to-do is returned', async () => {
		const res = await ask('kettle', repo({ todos: [todo('t3', 'private', 'u1')] }));
		expect((await res.json()).todos.map((t: { id: string }) => t.id)).toEqual(['t3']);
	});

	it('says which moment is private, so the finder can veil its words (docs/dev/02 §2.10.1)', async () => {
		const moments = [
			moment('Kettle hidden', 'j1', { visibility: 'private' }),
			moment('Kettle on the stove', 'j2')
		];
		const body = await (await ask('kettle', repo({ moments }))).json();
		expect(
			body.moments.map((m: { id: string; visibility?: string }) => [m.id, m.visibility])
		).toEqual([
			['j1', 'private'],
			['j2', 'shared']
		]);
	});

	it('another member’s private to-do is not returned', async () => {
		const res = await ask('kettle', repo({ todos: [todo('t2', 'private', 'u2')] }));
		expect((await res.json()).todos).toEqual([]);
	});

	it('no session is refused with the guard’s redirect, as the page’s load does', async () => {
		let thrown: unknown;
		try {
			await ask('kettle', repo(), null);
		} catch (error) {
			thrown = error;
		}
		expect(thrown).toMatchObject({ status: 302, location: '/login' });
	});
});
