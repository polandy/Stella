import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { Database } from 'bun:sqlite';
import { DEMO_THIRD_MEMBER_ID } from '../db/demo-constants';
import { ask } from '../domain/assistant/ask';
import { fakeOwnPeople } from '../domain/shared/idea-on-person.fixture';
import { inMemoryContactDirectory, somebody } from '../domain/testing/contacts';
import { sortItOut } from '../domain/assistant/sort-it-out';
import type { AskRecord } from '../../assistant/ask-records';
import { uniformPrompt } from '../../assistant/uniform';
import { createAssistantServices, type AssistantWiring } from './assistant';
import { eq, like } from 'drizzle-orm';
import type { Proposal } from '../../assistant/proposals';
import { contact, journalEntry } from '../db/schema';
import { uniformDescription } from '../domain/assistant/uniform';
import { demoServicesWiring } from '../testing/demo-services';
import { createServices } from './app-services';

// The assistant group: null without a configured model, the scripted stand-in in the demo.

const directory = inMemoryContactDirectory([somebody('t1', 'Tom Brunner', { firstName: 'Tom' })]);
const viewer = { id: 'u', householdId: 'h' };
const contextReads: AssistantWiring['contextReads'] = {
	listTiesOfVisibleTo: async () => [],
	listMembershipsOfVisibleTo: async () => []
};
/** Reads no test here calls: the unit cases only sort. */
const reads = {} as AssistantWiring['reads'];
const ownPeople = fakeOwnPeople();

let fetched: { mockRestore: () => void } | null = null;
afterEach(() => {
	fetched?.mockRestore();
	fetched = null;
});

describe('createAssistantServices', () => {
	it('is null without a configured model', () => {
		expect(
			createAssistantServices({
				config: { assistant: null },
				directory,
				contextReads,
				reads,
				ownPeople
			})
		).toBeNull();
	});

	it('sorts with the scripted stand-in in the demo', async () => {
		const services = createAssistantServices({
			config: { assistant: { mode: 'demo' } },
			directory,
			contextReads,
			reads,
			ownPeople
		});
		const sorted = await sortItOut(services!.sortItOutDeps, viewer, {
			text: 'Tom wishes for a scarf.',
			named: [],
			selfContactId: null,
			today: '2026-12-01',
			signal: new AbortController().signal
		});
		expect(sorted.proposals).toMatchObject([
			{ kind: 'gift', text: 'a scarf', person: { status: 'known', id: 't1' } }
		]);
	});

	it('sends one request per text, with no name of the household and no day in it', async () => {
		const bodies: string[] = [];
		const answer = {
			intent: 'change',
			changes: [{ action: 'gift_wish', person: 'Tom', text: 'a scarf' }]
		};
		const stub = async (_url: unknown, init?: RequestInit) => {
			bodies.push(String(init?.body));
			return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] });
		};
		fetched = spyOn(globalThis, 'fetch').mockImplementation(
			Object.assign(stub, { preconnect: fetch.preconnect })
		);
		const services = createAssistantServices({
			config: {
				assistant: {
					mode: 'http',
					url: 'http://model/v1',
					model: 'm',
					apiKey: null,
					temperature: 0,
					reasoningEffort: 'none',
					timeoutSeconds: 75
				}
			},
			directory,
			contextReads,
			reads,
			ownPeople
		});
		const sorted = await sortItOut(services!.sortItOutDeps, viewer, {
			text: 'Tom wishes for a scarf.',
			named: ['t1'],
			selfContactId: null,
			today: '2026-12-01',
			signal: new AbortController().signal
		});
		expect(sorted.proposals).toMatchObject([{ kind: 'gift', text: 'a scarf' }]);
		expect(bodies).toHaveLength(1);
		expect(bodies[0]).toContain('Tom wishes for a scarf.');
		expect(bodies[0]).not.toMatch(/Brunner|2026-12-01|"tools"/);
	});

	it('gives a rewrite the model and the deadline and nothing else', async () => {
		const http = {
			mode: 'http',
			url: 'http://model/v1',
			model: 'm',
			apiKey: null,
			temperature: 0,
			reasoningEffort: 'none',
			timeoutSeconds: 75
		} as const;
		for (const assistant of [http, { mode: 'demo' } as const]) {
			const services = createAssistantServices({
				config: { assistant },
				directory,
				contextReads,
				reads,
				ownPeople
			})!;
			expect(Object.keys(services.uniformDeps).sort()).toEqual(['deadline', 'model']);
			expect(services.uniformDeps.model).toBe(services.askDeps.model);
		}
	});

	it('gives each request one deadline of the configured seconds, the demo the default', () => {
		const asked: number[] = [];
		const timeout = (ms: number) => {
			asked.push(ms);
			return new AbortController().signal;
		};
		const http = {
			mode: 'http',
			url: 'http://model/v1',
			model: 'm',
			apiKey: null,
			temperature: 0,
			reasoningEffort: 'none',
			timeoutSeconds: 75
		} as const;
		for (const assistant of [http, { mode: 'demo' } as const]) {
			const services = createAssistantServices({
				config: { assistant },
				directory,
				contextReads,
				reads,
				ownPeople,
				timeout
			})!;
			services.sortItOutDeps.deadline();
			services.askDeps.deadline();
			services.uniformDeps.deadline();
			services.suggestDeps.deadline();
		}
		expect(asked).toEqual([...Array(4).fill(75_000), ...Array(4).fill(60_000)]);
	});

	it('hands Settings the configuration with the key masked, never the key itself', () => {
		const services = createAssistantServices({
			config: {
				assistant: {
					mode: 'http',
					url: 'https://openrouter.ai/api/v1',
					model: 'openai/gpt-5.5',
					apiKey: 'sk-or-v1-0123456789abcdef0123456789abcdef',
					temperature: 0,
					reasoningEffort: 'none',
					timeoutSeconds: 75
				}
			},
			directory,
			contextReads,
			reads,
			ownPeople
		});
		expect(services?.summary).toEqual({
			mode: 'http',
			url: 'https://openrouter.ai/api/v1',
			model: 'openai/gpt-5.5',
			key: 'sk-o••••cdef',
			temperature: 0,
			reasoningEffort: 'none',
			timeoutSeconds: 75
		});
		expect(JSON.stringify(services?.summary)).not.toContain('0123456789');
	});
});

/** The assistant group over the seeded demo household, as the server builds it; `adjust` runs after the seed. */
function demoServices(adjust?: (sqlite: Database) => void) {
	return createServices(demoServicesWiring(adjust)).assistant!;
}

const household = 'demo-household';
const admin = { id: 'demo-user-admin', householdId: household };
const lukas = { id: DEMO_THIRD_MEMBER_ID, householdId: household };
const today = '2026-12-02';
const texts = (records: AskRecord[]) => records.map((r) => r.text).join('\n');

describe('Ask’s lookups over the demo household', () => {
	it('reads a person as the member may: another member’s private note stays out', async () => {
		const { lookups } = demoServices().askDeps;
		const forAdmin = await lookups.person(admin, 'Noah', today);
		expect(forAdmin[0]).toMatchObject({ kind: 'person', href: '/contacts/demo-c-noah' });
		expect(texts(forAdmin)).toContain('Torhüter bei den Junioren E.');
		expect(texts(forAdmin)).toContain('Noah will im Sommer mit ins Lager');
		expect(texts(forAdmin)).not.toContain('Vulkane');

		const forLukas = await lookups.person(lukas, 'Noah', today);
		expect(forLukas.find((r) => r.text.includes('Vulkane'))).toMatchObject({
			kind: 'note',
			private: true,
			href: '/contacts/demo-c-noah#section-notes'
		});
	});

	it('searches as the member, and lists only the people a name fits several of', async () => {
		const { lookups } = demoServices().askDeps;
		expect(texts(await lookups.search(admin, 'Vulkane'))).not.toContain('Vulkane');
		expect(texts(await lookups.search(lukas, 'Vulkane'))).toContain('Vulkane');
		const brunners = await lookups.person(admin, 'Brunner', today);
		expect(brunners.length).toBeGreaterThan(1);
		expect(brunners.every((r) => r.kind === 'person')).toBe(true);
		expect(await lookups.person(admin, 'Nobody Known', today)).toEqual([]);
	});

	it('lists the dates coming up within the days asked, nearest first, at most twenty', async () => {
		const { lookups } = demoServices().askDeps;
		const year = await lookups.upcoming(admin, 366, today);
		expect(year).toHaveLength(20);
		expect(year.map((r) => r.day)).toEqual(year.map((r) => r.day).sort());
		const fortnight = await lookups.upcoming(admin, 14, today);
		expect(fortnight.map((r) => `${r.day} ${r.person}`)).toEqual(['2026-12-15 Bettina Roth']);
	});

	it('labels each source with the record’s own words, never the English facts the model reads', async () => {
		const { lookups } = demoServices().askDeps;
		const found = [
			...(await lookups.person(admin, 'Noah', today)),
			...(await lookups.search(admin, 'Audiobook'))
		];
		expect(found.find((r) => r.kind === 'gift')).toMatchObject({
			text: 'idea: Audiobook player with big buttons',
			label: 'Audiobook player with big buttons'
		});
		expect(
			found.filter((r) => /^(idea|received|given|done): | — in \d+ days/.test(r.label))
		).toEqual([]);
	});

	it('gives a person’s own dates with their lookup, however far off', async () => {
		const { lookups } = demoServices().askDeps;
		const noah = await lookups.person(admin, 'Noah', today);
		expect(noah.find((r) => r.kind === 'date' && r.text.startsWith('birthday'))).toMatchObject({
			day: '2027-09-08',
			text: 'birthday — turns 10 — in 280 days',
			label: '',
			occasion: 'birthday',
			href: '/contacts/demo-c-noah'
		});
	});

	it('marks a private person’s dates private, from their lookup and from upcoming', async () => {
		const { lookups } = demoServices((sqlite) =>
			sqlite.run("UPDATE contact SET visibility = 'private' WHERE id = 'demo-c-bettina'")
		).askDeps;
		const ofBettina = (records: AskRecord[]) =>
			records.filter((r) => r.kind === 'date' && r.person === 'Bettina Roth');
		const fromPerson = ofBettina(await lookups.person(admin, 'Bettina', today));
		const fromUpcoming = ofBettina(await lookups.upcoming(admin, 14, today));
		expect(fromPerson.length).toBeGreaterThan(0);
		expect(fromUpcoming).toHaveLength(1);
		expect([...fromPerson, ...fromUpcoming].every((r) => r.private)).toBe(true);
		const shared = await lookups.upcoming(admin, 366, today);
		expect(shared.filter((r) => r.person !== 'Bettina Roth').some((r) => r.private)).toBe(false);
	});

	it('sorts person facts against the record: a birthday already known stays out, a school stage comes in', async () => {
		const { sortItOutDeps } = demoServices();
		const sorted = await sortItOut(sortItOutDeps, admin, {
			text: 'Noah hat am 8.9. Geburtstag und ist in der 4. Klasse.',
			named: ['demo-c-noah'],
			selfContactId: null,
			today,
			signal: new AbortController().signal
		});
		expect(sorted.proposals).toMatchObject([
			{
				kind: 'school',
				person: { status: 'known', id: 'demo-c-noah' },
				text: '4. Klasse (2026/27)',
				previous: null
			}
		]);
	});

	it('reads the school stage on record and the birthday the age gives, as the person page shows them', async () => {
		const { sortItOutDeps } = demoServices((sqlite) =>
			sqlite.run(
				"INSERT INTO contact_field (id, contact_id, kind, value) VALUES ('f-school', 'demo-c-noah', 'school', '3. Klasse (2025/26)')"
			)
		);
		const sorted = await sortItOut(sortItOutDeps, admin, {
			text: 'Noah ist 9 Jahre alt und in der 4. Klasse.',
			named: ['demo-c-noah'],
			selfContactId: null,
			today,
			signal: new AbortController().signal
		});
		expect(sorted.proposals).toMatchObject([
			{ kind: 'school', text: '4. Klasse (2026/27)', previous: '3. Klasse (2025/26)' }
		]);
	});

	it('answers a question end to end with the demo stand-in, citing what it found', async () => {
		const { askDeps } = demoServices();
		const answered = await ask(askDeps, lukas, {
			question: 'What about Noah?',
			today,
			language: 'en',
			signal: new AbortController().signal
		});
		expect(answered?.lookedUp).toEqual([{ tool: 'person', argument: 'Noah' }]);
		expect(answered?.text).toContain('Noah Brunner');
		expect(answered?.sources[0]).toMatchObject({ kind: 'person', href: '/contacts/demo-c-noah' });
	});

	it('never offers another member’s private person for a mistyped name', async () => {
		const { sortItOutDeps } = demoServices((sqlite) =>
			sqlite.run(
				"UPDATE contact SET visibility = 'private', created_by = ? WHERE id = 'demo-c-noah'",
				[DEMO_THIRD_MEMBER_ID]
			)
		);
		const input = {
			text: 'Naoh Brunner hat zu Weihnachten Lena das Buch Momo geschenkt',
			named: [],
			selfContactId: null,
			today,
			signal: new AbortController().signal
		};
		const forLukas = await sortItOut(sortItOutDeps, lukas, input);
		expect(forLukas.proposals[0]?.giver).toMatchObject({ status: 'known', id: 'demo-c-noah' });
		const forAdmin = await sortItOut(sortItOutDeps, admin, input);
		expect(JSON.stringify(forAdmin)).not.toContain('demo-c-noah');
		expect(JSON.stringify(forAdmin)).not.toContain('Noah Brunner');
	});
});

describe('a description rewritten over the demo household', () => {
	it('sends the form and the text to the model, and no name of the household', async () => {
		const bodies: string[] = [];
		const stub = async (_url: unknown, init?: RequestInit) => {
			bodies.push(String(init?.body));
			const content = JSON.stringify({ description: 'Zweitwort.' });
			return Response.json({ choices: [{ message: { content } }] });
		};
		fetched = spyOn(globalThis, 'fetch').mockImplementation(
			Object.assign(stub, { preconnect: fetch.preconnect })
		);
		const wiring = demoServicesWiring();
		const names = wiring.db
			.select()
			.from(contact)
			.all()
			.flatMap((person) => person.displayName.split(' '));
		const { uniformDeps } = createServices({
			...wiring,
			config: {
				...wiring.config,
				assistant: {
					mode: 'http',
					url: 'http://model/v1',
					model: 'm',
					apiKey: null,
					temperature: 0,
					reasoningEffort: 'none',
					timeoutSeconds: 75
				}
			}
		}).assistant!;
		await uniformDescription(uniformDeps, {
			text: 'Zweitwort',
			form: 'Erstwort',
			signal: new AbortController().signal
		});
		expect(bodies).toHaveLength(1);
		const sent = JSON.parse(bodies[0]!) as { messages: { content: string }[] };
		const { system, user } = uniformPrompt('Erstwort', 'Zweitwort');
		expect(sent.messages.map((message) => message.content)).toEqual([system, user]);
		expect(names.length).toBeGreaterThan(5);
		for (const name of names) expect(bodies[0]).not.toContain(name);
	});
});

describe('the partnership a death would end, as the server reads it', () => {
	/** The record *Sort it out* and the MCP endpoint weigh a death of Markus against, as the demo's first member. */
	async function markusAsRead(hidden = false) {
		const wiring = demoServicesWiring();
		const named = (name: string) =>
			wiring.db
				.select()
				.from(contact)
				.where(like(contact.displayName, `${name} %`))
				.get()!;
		const markus = named('Markus');
		const sandra = named('Sandra');
		if (hidden)
			wiring.db
				.update(contact)
				.set({ visibility: 'private', createdBy: DEMO_THIRD_MEMBER_ID })
				.where(eq(contact.id, sandra.id))
				.run();
		const member = { id: markus.createdBy, householdId: markus.householdId };
		const [weighed] = await createServices(wiring).mcp.tools.weigh(
			member,
			[deathOf(markus.id)],
			'2026-12-02'
		);
		return { partner: weighed?.records?.[markus.id]?.partner, spouse: sandra.displayName };
	}

	it('names the spouse', async () => {
		const { partner, spouse } = await markusAsRead();
		expect(partner).toEqual({ kind: 'marriage', name: spouse });
	});

	it('names nobody the member cannot see', async () => {
		expect((await markusAsRead(true)).partner).toBeNull();
	});
});

describe('the moments a correction may mean, as the server reads them', () => {
	it('names the author of another member’s and marks the member’s own', async () => {
		const wiring = demoServicesWiring();
		const at = { householdId: household, contactId: 'demo-c-noah', subjectKey: 'demo-c-noah' };
		wiring.db
			.insert(journalEntry)
			.values([
				{ ...at, id: 'own', createdBy: admin.id, entryDate: '2026-11-30', body: 'Im Kino' },
				{ ...at, id: 'theirs', createdBy: lukas.id, entryDate: '2026-11-29', body: 'Im Zoo' }
			])
			.run();
		const { weigh } = createServices(wiring).mcp.tools;
		const foundOn = async (day: string) => {
			const correction: Proposal = { ...deathOf('demo-c-noah'), kind: 'momentChange', day };
			const [weighed] = await weigh(admin, [correction], today);
			return weighed?.found?.['demo-c-noah']?.map(({ id, mine, author }) => [id, mine, author]);
		};
		expect(await foundOn('2026-11-30')).toEqual([['own', true, null]]);
		expect(await foundOn('2026-11-29')).toEqual([['theirs', false, 'Lukas Brunner']]);
	});
});

const deathOf = (id: string): Proposal => ({
	key: '0',
	kind: 'death',
	person: { status: 'known', id },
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
	dated: null
});
