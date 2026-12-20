import { describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { DEMO_THIRD_MEMBER_ID } from '../db/demo-constants';
import { seedDemoData } from '../db/demo-seed';

import { ensureSearchIndex } from '../db/search-index';
import { seedRelationshipTypes } from '../db/seed';
import { ask } from '../domain/assistant/ask';
import { inMemoryContactDirectory, somebody } from '../domain/testing/contacts';
import { fixedClock, sequentialIds } from '../domain/testing';
import { sortItOut } from '../domain/assistant/sort-it-out';
import type { AskRecord } from '../../assistant/ask-records';
import { createAssistantServices, type AssistantWiring } from './assistant';
import { createServices } from './app-services';
import { testDb } from '../testing/test-db';

// The assistant group: null without a configured model, the scripted stand-in in the demo.

const directory = inMemoryContactDirectory([somebody('t1', 'Tom Brunner', { firstName: 'Tom' })]);
const viewer = { id: 'u', householdId: 'h' };
/** Reads no test here calls: the unit cases only sort. */
const reads = {} as AssistantWiring['reads'];

describe('createAssistantServices', () => {
	it('is null without a configured model', () => {
		expect(createAssistantServices({ config: { assistant: null }, directory, reads })).toBeNull();
	});

	it('sorts with the scripted stand-in in the demo', async () => {
		const services = createAssistantServices({
			config: { assistant: { mode: 'demo' } },
			directory,
			reads
		});
		const sorted = await sortItOut(services!.sortItOutDeps, viewer, {
			text: 'Tom wishes for a scarf.',
			named: [],
			today: '2026-12-01'
		});
		expect(sorted.proposals).toMatchObject([
			{ kind: 'gift', text: 'a scarf', person: { status: 'known', id: 't1' } }
		]);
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
			reads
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

/** The whole graph over the seeded demo household, as the server builds it; `adjust` runs after the seed. */
function demoServices(adjust?: (sqlite: Database) => void) {
	const { sqlite, db } = testDb();
	ensureSearchIndex(sqlite);
	seedRelationshipTypes(db);
	const clock = fixedClock(Date.UTC(2026, 11, 2, 12));
	seedDemoData(db, { hashPassword: (password) => `stub:${password}`, clock });
	adjust?.(sqlite);
	const services = createServices({
		config: {
			url: 'https://stella.example.test',
			auth: { local: true, oidc: false },
			oidc: {
				issuer: '',
				clientId: '',
				clientSecret: '',
				redirectUri: '',
				scopes: 'openid',
				providerName: 'authelia',
				allowedGroups: [],
				adminGroups: [],
				allowedEmails: [],
				jitProvision: false,
				linkByEmail: false,
				syncRoles: false,
				syncProfile: false,
				rpLogout: false
			},
			immich: null,
			nextcloud: null,
			assistant: { mode: 'demo' },
			sessionSecret: 'a-session-secret',
			updateCheck: false,
			giftCurrency: 'CHF',
			updateFeedUrl: '',
			mediaDir: '/nonexistent/stella-media'
		},
		db,
		sqlite,
		clock,
		ids: sequentialIds(),
		version: '1.0.0'
	});
	return services.assistant!;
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
			today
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
			today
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
			language: 'en'
		});
		expect(answered?.lookedUp).toEqual([{ tool: 'person', argument: 'Noah' }]);
		expect(answered?.text).toContain('Noah Brunner');
		expect(answered?.sources[0]).toMatchObject({ kind: 'person', href: '/contacts/demo-c-noah' });
	});
});
