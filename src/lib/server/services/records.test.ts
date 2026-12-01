import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';
import { registerFirstAdmin, type AuthUser } from '../auth/accounts';
import { hashPassword, verifyPassword } from '../auth/password';
import type { Clock } from '../clock';
import { createDrizzleAccountRepository } from '../db/account-repository';
import { createDrizzleContactRepository } from '../db/contact-repository';
import { createDrizzleGiftRepository } from '../db/gift-repository';
import { createDrizzlePlanRepository } from '../db/plan-repository';
import { createDrizzleTodoRepository } from '../db/todo-repository';
import * as schema from '../db/schema';
import {
	addContactField,
	listContactFields,
	removeContactField
} from '../domain/contact-fields/contact-fields';
import { createContact } from '../domain/contacts/create-contact';
import {
	addImportantDate,
	listImportantDates,
	removeImportantDate
} from '../domain/dates/important-dates';
import { calendarFeed } from '../domain/dates/calendar-feed';
import { listTagsForContact } from '../domain/tags/tag-lists';
import { assignTagByName } from '../domain/tags/tags';
import { addTodo } from '../domain/todos/todos';
import type { IdGenerator } from '../id';
import { createTranslator } from '../../i18n/translate';
import { createServices } from './app-services';
import type { AuthConfig } from './auth';
import { createRecordServices, type RecordWiring } from './records';

/*
 * The records group of the composition root (docs/dev/08 §8.3), built over a real in-memory SQLite:
 * what the edge gets from `locals.services.records` must work end to end — a field, a date and
 * a tag added through the group show on the person they were added to.
 */

const clock: Clock = { now: () => Date.UTC(2026, 9, 8, 9) };
let counter = 0;
const ids: IdGenerator = { next: () => `id-${++counter}` };

let sqlite: Database;
let db: BunSQLiteDatabase<typeof schema>;
let wiring: RecordWiring;
let admin: AuthUser;

beforeEach(async () => {
	counter = 0;
	sqlite = new Database(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON;');
	db = drizzle(sqlite, { schema });
	migrate(db, { migrationsFolder: './drizzle' });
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
	wiring = {
		db,
		clock,
		ids,
		contacts: createDrizzleContactRepository(db),
		todos: createDrizzleTodoRepository(db),
		gifts: createDrizzleGiftRepository(db),
		plans: createDrizzlePlanRepository(db)
	};
});

const viewerOf = (user: AuthUser) => ({ id: user.id, householdId: user.householdId });

async function addPerson(firstName: string) {
	return createContact(
		{ contacts: createDrizzleContactRepository(db), ids, clock },
		{
			userId: admin.id,
			householdId: admin.householdId,
			defaultVisibility: 'shared',
			locale: 'en'
		},
		{ firstName, lastName: 'Pollari' }
	);
}

describe('createRecordServices', () => {
	it('hands each record use-case the one repository the edge reads', () => {
		const records = createRecordServices(wiring);
		expect(records.importantDateDeps.dates).toBe(records.importantDates);
		expect(records.tagDeps.tags).toBe(records.tags);
	});

	it('wires the injected clock and ids', () => {
		const records = createRecordServices(wiring);
		for (const deps of [records.contactFieldDeps, records.importantDateDeps, records.tagDeps]) {
			expect(deps.clock).toBe(clock);
			expect(deps.ids).toBe(ids);
		}
	});

	it('shows a field, a date and a tag added through the group on their person', async () => {
		const records = createRecordServices(wiring);
		const anna = await addPerson('Anna');

		const fieldId = await addContactField(records.contactFieldDeps, {
			contactId: anna,
			kind: 'email',
			value: 'anna@example.test'
		});
		const dateId = await addImportantDate(records.importantDateDeps, {
			contactId: anna,
			kind: 'anniversary',
			date: '2010-06-12'
		});
		const tagId = await assignTagByName(records.tagDeps, admin.householdId, anna, 'Climbing');

		const fields = await listContactFields(records.contactFieldDeps, viewerOf(admin), anna);
		expect(fields.map((field) => field.id)).toEqual([fieldId]);
		const dates = await listImportantDates(records.importantDateDeps, viewerOf(admin), anna);
		expect(dates.map((date) => date.id)).toEqual([dateId]);
		const tags = await listTagsForContact(records.tagListDeps, viewerOf(admin), anna);
		expect(tags.map((tag) => tag.id)).toEqual([tagId]);
	});

	it('puts a dated to-do noted on a person into the calendar link', async () => {
		const records = createRecordServices(wiring);
		expect(records.calendarFeedDeps.todos).toBe(wiring.todos);
		expect(records.calendarFeedDeps.gifts).toBe(wiring.gifts);
		expect(records.calendarFeedDeps.plans).toBe(wiring.plans);
		const anna = await addPerson('Anna');
		await addTodo(
			{ todos: wiring.todos, contacts: wiring.contacts, ids, clock },
			{ userId: admin.id, householdId: admin.householdId },
			{ contactId: anna, title: 'Give back the book', dueOn: '2026-10-12', visibility: 'shared' }
		);

		const ics = await calendarFeed(records.calendarFeedDeps, {
			viewer: viewerOf(admin),
			translate: createTranslator('en'),
			intlLocale: 'en-GB',
			selfContactId: null,
			origin: 'https://stella.example'
		});
		expect(ics).toContain('DTSTART;VALUE=DATE:20261012');
		expect(ics).toContain('SUMMARY:To-do: Give back the book (Anna Pollari)');
	});

	it('puts a dated outing idea into the calendar link once, ahead, and never to the wrong member', async () => {
		const records = createRecordServices(wiring);
		const heinz = await addPerson('Heinz');
		const mia = await addPerson('Mia');
		db.insert(schema.user)
			.values({
				id: 'member-2',
				householdId: admin.householdId,
				email: 'mia@example.test',
				name: 'Mia',
				selfContactId: mia
			})
			.run();
		const idea = {
			createdBy: admin.id,
			whenKind: 'on_date' as const,
			whenOn: '2026-12-06',
			createdAt: Date.UTC(2026, 0, 10)
		};
		db.insert(schema.activityIdea)
			.values([
				{ id: 'p-shared', contactId: heinz, title: 'Zoo', ...idea },
				{ id: 'p-private', contactId: heinz, title: 'Night tour', visibility: 'private', ...idea },
				{ id: 'p-surprise', contactId: mia, title: 'Circus', hiddenFromPerson: 1, ...idea }
			])
			.run();
		const feedFor = (viewer: { id: string; householdId: string }) =>
			calendarFeed(records.calendarFeedDeps, {
				viewer,
				translate: createTranslator('en'),
				intlLocale: 'en-GB',
				selfContactId: null,
				origin: 'https://stella.example'
			});

		const own = await feedFor(viewerOf(admin));
		expect(own).toContain('SUMMARY:Outing ahead: Zoo (Heinz Pollari)');
		expect(own).toContain('DTSTART;VALUE=DATE:20260907');
		expect(own).not.toContain('DTSTART;VALUE=DATE:20261206');
		expect(own).toContain('Night tour');
		expect(own).toContain('Circus');
		const other = await feedFor({ id: 'member-2', householdId: admin.householdId });
		expect(other).toContain('UID:plan-p-shared@stella');
		expect(other).not.toContain('Night tour');
		expect(other).not.toContain('Circus');
	});

	it('removes a field and a date through the group, checking the person against the lookup', async () => {
		const records = createRecordServices(wiring);
		expect(records.contactFieldDeps.contacts).toBe(wiring.contacts);
		expect(records.importantDateDeps.contacts).toBe(wiring.contacts);
		const anna = await addPerson('Anna');
		const fieldId = await addContactField(records.contactFieldDeps, {
			contactId: anna,
			kind: 'email',
			value: 'anna@example.test'
		});
		const dateId = await addImportantDate(records.importantDateDeps, {
			contactId: anna,
			kind: 'anniversary',
			date: '2010-06-12'
		});

		await removeContactField(records.contactFieldDeps, viewerOf(admin), {
			contactId: anna,
			fieldId
		});
		await removeImportantDate(records.importantDateDeps, viewerOf(admin), {
			contactId: anna,
			dateId
		});

		expect(await listContactFields(records.contactFieldDeps, viewerOf(admin), anna)).toEqual([]);
		expect(await listImportantDates(records.importantDateDeps, viewerOf(admin), anna)).toEqual([]);
	});
});

describe('createServices', () => {
	it('groups the records context under `records`', () => {
		const config: AuthConfig = {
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
			}
		};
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
				updateFeedUrl: '',
				mediaDir: '/nonexistent/stella-media'
			},
			db,
			sqlite,
			clock,
			ids,
			version: '1.0.0'
		});
		expect(services.records.tagDeps.tags).toBe(services.records.tags);
		expect(services.records.contactFieldDeps.clock).toBe(clock);
		expect(services.records.contactFieldDeps.contacts).toBe(services.people.contacts);
		expect(services.records.importantDateDeps.contacts).toBe(services.people.contacts);
	});
});
