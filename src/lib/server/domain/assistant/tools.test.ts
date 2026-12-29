import { NO_STOCK } from '../../../../../scripts/assistant-eval/records';
import { describe, expect, it } from 'bun:test';
import type { AskRecord } from '../../../assistant/ask-records';
import type { RecordedFacts } from '../../../assistant/person-facts';
import type { Proposal } from '../../../assistant/proposals';
import { createServices } from '../../services/app-services';
import { demoServicesWiring } from '../../testing/demo-services';
import { relatedReads } from '../testing/related';
import { createAssistantTools } from './tools';
import { NO_MOMENTS } from '../testing/moments';
import type { RecordReads } from './weigh-records';

/** No record of anybody: the tests of other changes weigh none. */
const noRecords: RecordReads = {
	...NO_MOMENTS,
	gifts: { listForContactVisibleTo: async () => [] },
	todos: {
		listOpenForContactVisibleTo: async () => [],
		listStoryPageForContactVisibleTo: async () => []
	},
	plans: { listForContactVisibleTo: async () => [] },
	notes: { listForContactVisibleTo: async () => [] },
	dates: { listForContactVisibleTo: async () => [] },
	stock: { listVisibleTo: async () => [], piecesVisibleTo: async () => [] }
};

const viewer = { id: 'u', householdId: 'h' };
const today = '2026-12-20';

const note: AskRecord = {
	key: 'n1',
	kind: 'note',
	person: 'Lea Brunner',
	personId: 'c1',
	text: 'x'.repeat(400),
	label: 'Long',
	day: '2026-03-02',
	href: '/contacts/c1#section-notes',
	private: false
};

function toolsOver(recorded: Record<string, RecordedFacts> = {}) {
	const asked: string[] = [];
	const tools = createAssistantTools({
		lookups: {
			person: async (_v, name, day) => {
				asked.push(`person ${name} ${day}`);
				return [note];
			},
			upcoming: async (_v, days, day) => {
				asked.push(`upcoming ${days} ${day}`);
				return [];
			},
			search: async (_v, words) => {
				asked.push(`search ${words}`);
				return [];
			}
		},
		facts: {
			recordedFacts: async (_v, contactId) => {
				asked.push(`facts ${contactId}`);
				return recorded[contactId] ?? { birthday: null, birthYear: null, school: null };
			},
			recordedPerson: async () => null
		},
		related: relatedReads(),
		standings: { standingsOf: async () => ({}) },
		records: noRecords,
		stock: NO_STOCK
	});
	return { tools, asked };
}

const proposal = (over: Partial<Proposal>): Proposal => ({
	key: '0',
	kind: 'school',
	person: { status: 'known', id: 'c1' },
	text: '',
	day: null,
	month: null,
	when: null,
	dateKind: null,
	given: false,
	occasion: null,
	age: null,
	birthYear: null,
	giver: null,
	previous: null,
	dated: null,
	...over
});

describe('createAssistantTools — read', () => {
	it('runs a lookup as the member and hands back only what the model needs, the text cut', async () => {
		const { tools, asked } = toolsOver();
		const result = await tools.read(
			viewer,
			{ name: 'person', arguments: { name: ' Lea ' } },
			today
		);
		expect(asked).toEqual([`person Lea ${today}`]);
		expect(result).toEqual({
			records: [
				{ kind: 'note', person: 'Lea Brunner', text: `${'x'.repeat(299)}…`, day: '2026-03-02' }
			]
		});
	});

	it('marks a private record, and leaves the key off a shared one', async () => {
		const tools = createAssistantTools({
			lookups: {
				person: async () => [
					{ ...note, text: 'secret', private: true },
					{ ...note, key: 'n2', text: 'open' }
				],
				upcoming: async () => [],
				search: async () => []
			},
			facts: {
				recordedFacts: async () => ({ birthday: null, birthYear: null, school: null }),
				recordedPerson: async () => null
			},
			related: relatedReads(),
			standings: { standingsOf: async () => ({}) },
			records: noRecords,
			stock: NO_STOCK
		});
		const result = await tools.read(viewer, { name: 'person', arguments: { name: 'Lea' } }, today);
		expect(result).toStrictEqual({
			records: [
				{ kind: 'note', person: 'Lea Brunner', text: 'secret', day: '2026-03-02', private: true },
				{ kind: 'note', person: 'Lea Brunner', text: 'open', day: '2026-03-02' }
			]
		});
	});

	it('hands a client that writes the ids to name the person and the record by, none for a date', async () => {
		const gift: AskRecord = { ...note, key: 'gift:g7', kind: 'gift', text: 'Fondue set' };
		const birthday: AskRecord = {
			...note,
			key: 'date:c1:birthday::2019-03-02',
			kind: 'date',
			text: 'birthday',
			occasion: 'birthday'
		};
		const tools = createAssistantTools({
			lookups: {
				person: async () => [gift, birthday],
				upcoming: async () => [],
				search: async () => []
			},
			facts: {
				recordedFacts: async () => ({ birthday: null, birthYear: null, school: null }),
				recordedPerson: async () => null
			},
			related: relatedReads(),
			standings: { standingsOf: async () => ({}) },
			records: noRecords,
			stock: NO_STOCK
		});
		const call = { name: 'person', arguments: { name: 'Lea' } };
		expect(await tools.read(viewer, call, today, { ids: true })).toEqual({
			records: [
				{
					kind: 'gift',
					person: 'Lea Brunner',
					text: 'Fondue set',
					day: '2026-03-02',
					personId: 'c1',
					id: 'g7'
				},
				{
					kind: 'date',
					person: 'Lea Brunner',
					text: 'birthday',
					day: '2026-03-02',
					personId: 'c1',
					id: null
				}
			],
			// Nobody the lookup found as a person, so no person's details.
			people: []
		});
		expect(await tools.read(viewer, call, today)).toEqual({
			records: [
				{ kind: 'gift', person: 'Lea Brunner', text: 'Fondue set', day: '2026-03-02' },
				{ kind: 'date', person: 'Lea Brunner', text: 'birthday', day: '2026-03-02' }
			]
		});
	});

	it('gives a stock record its id for stock_give, and no empty person', async () => {
		const kite: AskRecord = { ...note, key: 'stock:s1', kind: 'stock', person: '', personId: '' };
		const tools = createAssistantTools({
			lookups: {
				person: async () => [],
				upcoming: async () => [],
				search: async () => [{ ...kite, text: 'Kite — 1 free' }]
			},
			facts: {
				recordedFacts: async () => ({ birthday: null, birthYear: null, school: null }),
				recordedPerson: async () => null
			},
			related: relatedReads(),
			standings: { standingsOf: async () => ({}) },
			records: noRecords,
			stock: NO_STOCK
		});
		const call = { name: 'search', arguments: { words: 'kite' } };
		expect(await tools.read(viewer, call, today, { ids: true })).toStrictEqual({
			records: [{ kind: 'stock', person: '', text: 'Kite — 1 free', day: '2026-03-02', id: 's1' }]
		});
	});

	it('looks a month ahead when the model gives no number of days', async () => {
		const { tools, asked } = toolsOver();
		await tools.read(viewer, { name: 'upcoming', arguments: { days: null } }, today);
		await tools.read(viewer, { name: 'upcoming', arguments: { days: 7 } }, today);
		expect(asked).toEqual([`upcoming 30 ${today}`, `upcoming 7 ${today}`]);
	});

	it('answers a tool it does not know, or arguments that do not fit, with an error and runs nothing', async () => {
		const { tools, asked } = toolsOver();
		expect(await tools.read(viewer, { name: 'propose_note', arguments: {} }, today)).toEqual({
			error: 'No read tool is called propose_note.'
		});
		expect(await tools.read(viewer, { name: 'search', arguments: { words: '  ' } }, today)).toEqual(
			{
				error: 'The arguments do not fit the tool.'
			}
		);
		expect(await tools.read(viewer, { name: 'person', arguments: 'Lea' }, today)).toEqual({
			error: 'The arguments do not fit the tool.'
		});
		expect(
			await tools.read(viewer, { name: 'search', arguments: { words: 'Fondue' } }, today)
		).toEqual({
			records: []
		});
		expect(asked).toEqual(['search Fondue']);
	});
});

describe('createAssistantTools — weigh', () => {
	it('drops a fact already on record, shows the one a new fact replaces, and reads each person once', async () => {
		const { tools, asked } = toolsOver({
			c1: { birthday: '2021-10-17', birthYear: null, school: 'Krippe (2025/26)' }
		});
		const weighed = await tools.weigh(
			viewer,
			[
				proposal({ key: '0', kind: 'birthday', day: '2021-10-17' }),
				proposal({ key: '1', kind: 'school', text: '1. Kindergartenjahr (2026/27)' }),
				proposal({ key: '2', kind: 'note', text: 'Mag Käse' })
			],
			today
		);
		expect(weighed.map(({ key, previous }) => ({ key, previous }))).toEqual([
			{ key: '1', previous: 'Krippe (2025/26)' },
			{ key: '2', previous: null }
		]);
		expect(asked).toEqual(['facts c1']);
	});

	it('dates a given gift by its words and the recipient’s birthday, reading no record for one without words', async () => {
		const { tools, asked } = toolsOver({
			c1: { birthday: '2019-01-08', birthYear: null, school: null }
		});
		const gift = { kind: 'gift' as const, given: true, day: today };
		const weighed = await tools.weigh(
			viewer,
			[
				proposal({ ...gift, key: '0', when: 'zum Geburtstag' }),
				proposal({ ...gift, key: '1', when: 'zu Weihnachten' }),
				proposal({ ...gift, key: '2', person: { status: 'known', id: 'c2' } }),
				proposal({ key: '3', kind: 'gift', when: 'zu Weihnachten' })
			],
			today
		);
		expect(weighed.map(({ key, day, dated }) => ({ key, day, dated }))).toEqual([
			{ key: '0', day: '2027-01-08', dated: { years: ['2026-01-08', '2027-01-08'], today } },
			{ key: '1', day: '2026-12-24', dated: { years: ['2025-12-24', '2026-12-24'], today } },
			{ key: '2', day: today, dated: { years: [], today } },
			{ key: '3', day: null, dated: null }
		]);
		expect(asked).toEqual(['facts c1']);
	});

	it('dates a gift to a person still to be settled for each candidate, today until one is picked', async () => {
		const { tools } = toolsOver({
			c1: { birthday: '2019-01-08', birthYear: null, school: null }
		});
		const [weighed] = await tools.weigh(
			viewer,
			[
				proposal({
					kind: 'gift',
					given: true,
					day: today,
					when: 'zum Geburtstag',
					person: { status: 'open', said: 'Lea', candidateIds: ['c1', 'c2'] }
				})
			],
			today
		);
		expect(weighed?.day).toBe(today);
		expect(weighed?.byCandidate).toMatchObject({
			c1: { day: '2027-01-08' },
			c2: { day: today }
		});
	});

	it('dates a gift told for a birthday for anyone the member may pick, not only the candidates', async () => {
		const { tools, asked } = toolsOver({
			c1: { birthday: '2019-01-08', birthYear: null, school: null },
			c3: { birthday: '2018-11-02', birthYear: null, school: null }
		});
		const gift = proposal({
			kind: 'gift',
			given: true,
			day: today,
			when: 'zum Geburtstag',
			person: { status: 'open', said: 'Lea', candidateIds: ['c1'] }
		});
		const everyone = ['c1', 'c2', 'c3'];
		const [weighed] = await tools.weigh(viewer, [gift], today, everyone);
		const days = Object.entries(weighed?.byCandidate ?? {}).map(([id, fact]) => [id, fact?.day]);
		expect(days).toEqual([
			['c1', '2027-01-08'],
			['c3', '2026-11-02']
		]);
		expect(weighed?.byCandidate?.c3?.dated).toEqual({
			years: ['2025-11-02', '2026-11-02', '2027-11-02'],
			today
		});

		asked.length = 0;
		await tools.weigh(viewer, [{ ...gift, when: 'zu Weihnachten' }], today, everyone);
		expect(asked).toEqual(['facts c1']);
	});

	it('dates a to-do told by a birthday for its person and for anyone else picked', async () => {
		const { tools } = toolsOver({
			c1: { birthday: '2019-01-08', birthYear: null, school: null },
			c3: { birthday: '--11-02', birthYear: null, school: null }
		});
		const todo = proposal({ kind: 'todo', when: 'zum Geburtstag' });
		expect((await tools.weigh(viewer, [todo], today))[0]?.day).toBe('2027-01-08');
		const open = { status: 'open' as const, said: 'Lea', candidateIds: ['c2'] };
		const [weighed] = await tools.weigh(viewer, [{ ...todo, person: open }], today, ['c2', 'c3']);
		expect(weighed?.day).toBeNull();
		expect(weighed?.byCandidate).toMatchObject({ c2: { day: null }, c3: { day: '2027-11-02' } });
	});

	it('weighs a fact on a person still to be settled against each candidate', async () => {
		const { tools, asked } = toolsOver({
			c1: { birthday: '2021-10-17', birthYear: null, school: null },
			c2: { birthday: '2019-03-02', birthYear: null, school: null }
		});
		const open = proposal({
			kind: 'birthday',
			day: null,
			age: 5,
			birthYear: '2021',
			person: { status: 'open', said: 'Lea', candidateIds: ['c1', 'c2', 'c3'] }
		});
		const [weighed] = await tools.weigh(viewer, [open], today);
		expect(weighed?.byCandidate).toEqual({
			c1: null,
			c2: { ...open, day: '2021-03-02', birthYear: null, previous: '2019-03-02' },
			c3: open
		});
		expect(asked).toEqual(['facts c1', 'facts c2', 'facts c3']);
	});
});

describe('createAssistantTools — reads for a client that writes, over the demo household', () => {
	const ADMIN = { id: 'demo-user-admin', householdId: 'demo-household' };
	const MEMBER = { id: 'demo-user-member', householdId: 'demo-household' };
	const NOAH = 'demo-c-noah';
	/** The demo graph, with a circle only the other member sees that Noah is in. */
	function demo() {
		const services = createServices(
			demoServicesWiring((sqlite) => {
				sqlite.run(
					"INSERT INTO circle (id, household_id, created_by, visibility, name) VALUES ('secret', 'demo-household', 'demo-user-member', 'private', 'Surprise party')"
				);
				sqlite.run(
					"INSERT INTO circle_membership (id, circle_id, contact_id, created_by) VALUES ('m-secret', 'secret', ?, 'demo-user-member')",
					[NOAH]
				);
			})
		);
		return services.mcp.tools;
	}
	const person = { name: 'person', arguments: { name: 'Noah' } };

	it('person with ids also hands back links, circles, tags, dates and fields, each with its id', async () => {
		const result = await demo().read(ADMIN, person, today, { ids: true });
		if (!('people' in result) || !result.people) throw new Error('no people');
		const [noah] = result.people;
		expect(noah).toMatchObject({
			personId: NOAH,
			name: 'Noah Brunner',
			job: { title: null, company: null }
		});
		expect(noah?.relationships).toContainEqual({
			id: 'demo-rel-markus-noah-parent_child',
			otherId: 'demo-c-markus',
			otherName: 'Markus Brunner',
			relation: 'child',
			current: true
		});
		expect(noah?.relationships).toContainEqual(
			expect.objectContaining({ otherId: 'demo-c-luca', relation: 'friend' })
		);
		const circles = noah?.circles.map((one) => one.name).sort();
		expect(circles?.length).toBe(2);
		expect(circles).not.toContain('Surprise party');
		expect(noah?.circles.every((one) => one.id.length > 0)).toBe(true);
	});

	it('person with ids hands back dates, fields with a shared home, and tags by id; an end the member may not see is left out', async () => {
		const services = createServices(
			demoServicesWiring((sqlite) => {
				const run = (sql: string, ...args: string[]) => sqlite.run(sql, args);
				const by = 'demo-user-admin';
				run(
					"INSERT INTO important_date (id, contact_id, kind, label, date) VALUES ('d-name', ?, 'custom', 'Name day', '--06-12')",
					NOAH
				);
				run(
					"INSERT INTO contact_field (id, contact_id, kind, label, value) VALUES ('f-phone', ?, 'phone', 'Mobile', '079 111 22 33')",
					NOAH
				);
				run(
					"INSERT INTO home (id, household_id, label, value, created_by) VALUES ('h-shared', 'demo-household', 'Home', 'Lindenweg 4', ?)",
					by
				);
				run(
					"INSERT INTO home_member (home_id, contact_id, created_by) VALUES ('h-shared', ?, ?), ('h-shared', 'demo-c-markus', ?)",
					NOAH,
					by,
					by
				);
				run(
					"INSERT INTO tag (id, household_id, name) VALUES ('t-choir', 'demo-household', 'Choir')"
				);
				run("INSERT INTO contact_tag (contact_id, tag_id) VALUES (?, 't-choir')", NOAH);
				run(
					"INSERT INTO contact (id, household_id, created_by, visibility, display_name) VALUES ('hidden', 'demo-household', 'demo-user-member', 'private', 'Hidden Friend')"
				);
				run(
					"INSERT INTO relationship (id, household_id, from_contact_id, to_contact_id, type_id, created_by) VALUES ('r-hidden', 'demo-household', ?, 'hidden', 'friend', 'demo-user-member')",
					NOAH
				);
			})
		);
		const result = await services.mcp.tools.read(ADMIN, person, today, { ids: true });
		if (!('people' in result) || !result.people) throw new Error('no people');
		const [noah] = result.people;
		expect(noah?.dates).toContainEqual({
			id: 'd-name',
			kind: 'custom',
			label: 'Name day',
			day: '--06-12'
		});
		expect(noah?.fields).toContainEqual({
			id: 'f-phone',
			kind: 'phone',
			label: 'Mobile',
			value: '079 111 22 33'
		});
		expect(noah?.fields).toContainEqual({
			id: 'h-shared',
			kind: 'address',
			label: 'Home',
			value: 'Lindenweg 4'
		});
		expect(noah?.tags).toContainEqual({ id: 't-choir', name: 'Choir' });
		expect(JSON.stringify(noah)).not.toContain('hidden');
		expect(JSON.stringify(noah)).not.toContain('Hidden Friend');
		const asMember = await services.mcp.tools.read(MEMBER, person, today, { ids: true });
		if (!('people' in asMember) || !asMember.people) throw new Error('no people');
		expect(asMember.people[0]?.relationships).toContainEqual(
			expect.objectContaining({ id: 'r-hidden', otherId: 'hidden', otherName: 'Hidden Friend' })
		);
	});

	it('person without ids answers the records alone, as Ask reads them', async () => {
		const result = await demo().read(ADMIN, person, today);
		expect(Object.keys(result)).toEqual(['records']);
	});

	it('circles lists what the member may see, another member’s private one left out', async () => {
		const tools = demo();
		const names = async (viewer: typeof ADMIN) => {
			const result = await tools.read(viewer, { name: 'circles', arguments: {} }, today);
			if (!('circles' in result)) throw new Error('no circles');
			return result.circles.map((one) => one.name);
		};
		expect(await names(ADMIN)).not.toContain('Surprise party');
		expect(await names(MEMBER)).toContain('Surprise party');
		expect((await names(ADMIN)).length).toBe((await names(MEMBER)).length - 1);
	});
});
