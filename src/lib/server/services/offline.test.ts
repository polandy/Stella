import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Command } from '../../commands/commands';
import { registerFirstAdmin, type AuthUser } from '../auth/accounts';
import { hashPassword, verifyPassword } from '../auth/password';
import type { Clock } from '../clock';
import { createDrizzleAccountRepository } from '../db/account-repository';
import * as schema from '../db/schema';
import { dispatchCommand, type CommandActor } from '../domain/commands/dispatch';
import { listContacts } from '../domain/contacts/directory';
import type { IdGenerator } from '../id';
import { createServices, type AppServices } from './app-services';
import { createOfflineServices } from './offline';
import { testDb } from '../testing/test-db';
import { testConfig } from '../testing/test-config';

// The offline group over in-memory SQLite applies a command once: a resend answers with the first run's result.

const clock: Clock = { now: () => Date.UTC(2026, 9, 8, 9) };
let counter = 0;
const ids: IdGenerator = { next: () => `id-${++counter}` };

const config = testConfig();

let sqlite: Database;
let db: BunSQLiteDatabase<typeof schema>;
let services: AppServices;
let admin: AuthUser;

beforeEach(async () => {
	counter = 0;
	({ sqlite, db } = testDb());
	admin = await registerFirstAdmin(
		{ accounts: createDrizzleAccountRepository(db), ids, hashPassword, verifyPassword },
		{
			householdName: 'Pollari',
			email: 'andy@example.test',
			name: 'Andy',
			password: 'correct horse battery',
			locale: 'en'
		}
	);
	services = createServices({
		// Nothing here touches a file or the network: the media store is lazy on disk.
		config: {
			...config,
			immich: null,
			nextcloud: null,
			assistant: null,
			sessionSecret: 'a-session-secret',
			updateCheck: false,
			giftCurrency: 'CHF',
			productLookup: false,
			seedDemo: false,
			updateFeedUrl: '',
			mediaDir: '/nonexistent/stella-media'
		},
		db,
		sqlite,
		clock,
		ids,
		version: '1.0.0'
	});
});

const actorOf = (user: AuthUser): CommandActor => ({
	userId: user.id,
	householdId: user.householdId,
	locale: 'en'
});

const addAnna: Command = {
	id: 'cmd-anna',
	type: 'contact.add',
	payload: {
		firstName: 'Anna',
		lastName: 'Pollari',
		nickname: '',
		description: '',
		howWeMet: '',
		metPlace: '',
		birthDate: '',
		birthYearEstimate: '',
		gender: null,
		visibility: 'shared',
		isSelf: false
	},
	issuedAt: clock.now()
};

describe('createOfflineServices', () => {
	it('hands the dispatcher the one receipt book the group holds, and the injected clock', () => {
		const offline = createOfflineServices({
			db,
			clock,
			contexts: services,
			log: { error: () => {} }
		});
		expect(offline.commandDeps.receipts).toBe(offline.receipts);
		expect(offline.commandDeps.clock).toBe(clock);
	});

	it('knows no entry the member did not write', async () => {
		const offline = createOfflineServices({
			db,
			clock,
			contexts: services,
			log: { error: () => {} }
		});
		expect(await offline.entries.ownsEntry(admin.id, 'no-such-entry')).toBe(false);
	});
});

describe('createServices', () => {
	it('groups the offline context under `offline`', () => {
		expect(services.offline.commandDeps.receipts).toBe(services.offline.receipts);
		expect(services.offline.commandDeps.clock).toBe(clock);
	});

	it('applies a command once: the resend answers with the person the first run added', async () => {
		const { commandDeps } = services.offline;
		const first = await dispatchCommand(commandDeps, actorOf(admin), addAnna);
		const again = await dispatchCommand(commandDeps, actorOf(admin), addAnna);

		if (first.status !== 'applied' || again.status !== 'applied') {
			throw new Error('both runs should answer applied');
		}
		expect(first.repeated).toBe(false);
		expect(again.repeated).toBe(true);
		expect(again.result).toEqual(first.result);
		const people = await listContacts(services.people.contactDirectoryDeps, {
			id: admin.id,
			householdId: admin.householdId
		});
		expect(people.map((person) => person.firstName)).toEqual(['Anna']);
	});
});

describe('pruneChangeSets', () => {
	it('deletes sets older than 24 hours and keeps the one on the line', async () => {
		const day = 24 * 60 * 60 * 1000;
		const made = (id: string, createdAt: number) =>
			db
				.insert(schema.changeSet)
				.values({
					id,
					householdId: admin.householdId,
					memberId: admin.id,
					createdAt,
					inverse: '[]'
				})
				.run();
		made('too-old', clock.now() - day - 1);
		made('on-the-line', clock.now() - day);

		expect(await services.offline.pruneChangeSets()).toBe(1);
		expect(
			db
				.select()
				.from(schema.changeSet)
				.all()
				.map((row) => row.id)
		).toEqual(['on-the-line']);
	});
});

describe('pruneReceipts', () => {
	it('deletes receipts claimed more than 90 days ago and keeps the rest', async () => {
		const day = 24 * 60 * 60 * 1000;
		const now = clock.now();
		const { receipts, pruneReceipts } = services.offline;
		const claimed = (id: string, claimedAt: number) =>
			receipts.claim({
				id,
				memberId: admin.id,
				householdId: admin.householdId,
				type: 'moment.capture',
				claimedAt
			});
		await claimed('too-old', now - 90 * day - 1);
		await claimed('on-the-line', now - 90 * day);
		await claimed('recent', now - day);

		expect(await pruneReceipts()).toBe(1);
		expect(await receipts.find('too-old')).toBeNull();
		expect(await receipts.find('on-the-line')).not.toBeNull();
		expect(await receipts.find('recent')).not.toBeNull();
	});
});
