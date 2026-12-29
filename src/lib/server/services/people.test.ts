import { unexpectedLog } from '../domain/testing';
import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { registerFirstAdmin, type AuthUser } from '../auth/accounts';
import type { Clock } from '../clock';
import { createDrizzleAccountRepository } from '../db/account-repository';
import { createDrizzleKinshipGraphReads } from '../db/kinship-graph-read';
import * as schema from '../db/schema';
import { createContact } from '../domain/contacts/create-contact';
import { deleteContact } from '../domain/contacts/remove-contact';
import { setSelfContact } from '../domain/household/self-contact';
import type { IdGenerator } from '../id';
import { hashPassword, verifyPassword } from '../auth/password';
import { createServices } from './app-services';
import { createPeopleServices, type PeopleWiring } from './people';
import { testDb } from '../testing/test-db';
import { testConfig } from '../testing/test-config';

// The people group over in-memory SQLite: the contact repository exists once, so what one use-case writes the next reads.

const clock: Clock = { now: () => Date.UTC(2026, 9, 7, 9) };
let counter = 0;
const ids: IdGenerator = { next: () => `id-${++counter}` };
const deleted: string[] = [];
const media: PeopleWiring['media'] = {
	delete: async (key) => {
		deleted.push(key);
	}
};

let sqlite: Database;
let db: BunSQLiteDatabase<typeof schema>;
let wiring: PeopleWiring;
let admin: AuthUser;

beforeEach(async () => {
	counter = 0;
	deleted.length = 0;
	({ sqlite, db } = testDb());
	const accounts = createDrizzleAccountRepository(db);
	admin = await registerFirstAdmin(
		{ accounts, ids, hashPassword, verifyPassword },
		{
			householdName: 'Pollari',
			email: 'andy@example.test',
			name: 'Andy',
			password: 'correct horse battery',
			locale: 'en'
		}
	);
	wiring = {
		log: unexpectedLog,
		db,
		clock,
		ids,
		accounts,
		kinship: createDrizzleKinshipGraphReads(db),
		media
	};
});

const viewerOf = (user: AuthUser) => ({ id: user.id, householdId: user.householdId });

async function addAnna(contactDeps: Parameters<typeof createContact>[0]) {
	return createContact(
		contactDeps,
		{
			userId: admin.id,
			householdId: admin.householdId,
			defaultVisibility: 'shared',
			locale: 'en'
		},
		{ firstName: 'Anna', lastName: 'Pollari' }
	);
}

describe('createPeopleServices', () => {
	it('hands every use-case that writes a contact the one contact repository', async () => {
		const people = createPeopleServices(wiring);
		expect(people.contactDeps.contacts).toBe(people.contacts);
		expect(people.nameDeps.names).toBe(people.contacts);
		expect(people.lastNameDeps.names).toBe(people.contacts);
		expect(people.surnameDismissalDeps.names).toBe(people.contacts);
		expect(people.withoutLastNameDeps.withoutLastName).toBe(people.contacts);
		expect(people.withoutLastNameDeps.clock).toBe(clock);
		expect(people.selfContactDeps.contacts).toBe(people.contacts);
		expect(people.deleteContactDeps.contacts).toBe(people.contacts);
		// The lists are read models apart, each handed on as the one instance.
		expect(people.contactDirectoryDeps.directory).toBe(people.directory);
		expect(people.contactNameDeps.contactNames).toBe(people.contactNames);

		const id = await addAnna(people.contactDeps);
		expect((await people.contacts.findByIdVisibleTo(viewerOf(admin), id))?.displayName).toBe(
			'Anna Pollari'
		);
	});

	it('hands the injected clock and ids to the use-cases that write', () => {
		const people = createPeopleServices(wiring);
		for (const deps of [
			people.contactDeps,
			people.nameDeps,
			people.surnameDismissalDeps,
			people.deleteContactDeps
		]) {
			expect(deps.clock).toBe(clock);
			expect(deps.ids).toBe(ids);
		}
		expect(people.namesakeContextDeps.clock).toBe(clock);
	});

	it('shares one surname-dismissal repository between the review and the *not this name*', () => {
		const people = createPeopleServices(wiring);
		expect(people.surnameReviewDeps.surnameDismissals).toBe(
			people.surnameDismissalDeps.surnameDismissals
		);
		expect(people.surnameReviewDeps.kinship).toBe(wiring.kinship);
	});

	it('reads a namesake’s context through the same reads as the person context', () => {
		const people = createPeopleServices(wiring);
		expect(people.namesakeContextDeps.contextReads).toBe(people.personContextDeps.contextReads);
	});

	it('reads who a member is off the injected accounts', async () => {
		const people = createPeopleServices(wiring);
		expect(people.selfContactDeps.accounts).toBe(wiring.accounts);
		expect(await people.namesakeContextDeps.selfContactOf(admin.id)).toBeNull();

		const id = await addAnna(people.contactDeps);
		await setSelfContact(people.selfContactDeps, viewerOf(admin), id);
		expect(await people.namesakeContextDeps.selfContactOf(admin.id)).toBe(id);
	});

	it('unlinks a deleted person’s files through the injected media store', async () => {
		const people = createPeopleServices(wiring);
		const id = await addAnna(people.contactDeps);
		expect(
			await deleteContact(people.deleteContactDeps, { ...viewerOf(admin), isAdmin: true }, id)
		).toBe(true);
		expect(people.deleteContactDeps.photoFiles).toBe(media);
		expect(await people.contacts.findByIdVisibleTo(viewerOf(admin), id)).toBeNull();
	});
});

describe('createServices', () => {
	it('groups the people context under `people`, over the auth context’s accounts', () => {
		const config = testConfig();
		const services = createServices({
			// Nothing here touches a file: the media store is lazy on disk.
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
		expect(services.people.selfContactDeps.accounts).toBe(services.auth.accounts);
	});
});
