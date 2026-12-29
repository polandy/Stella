import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { registerFirstAdmin, type AuthUser } from '../../auth/accounts';
import { hashPassword, verifyPassword } from '../../auth/password';
import type { Clock } from '../../clock';
import { createCommandHandlers } from '../../commands/handlers';
import { createDrizzleAccountRepository } from '../../db/account-repository';
import * as schema from '../../db/schema';
import type { IdGenerator } from '../../id';
import { createServices, type AppServices } from '../../services/app-services';
import { testConfig } from '../../testing/test-config';
import { testDb } from '../../testing/test-db';
import { BlankCircleNameError, CircleGoneError } from '../circles/circle-details';
import { createContact } from '../contacts/create-contact';
import { ContactGoneError } from '../contacts/require-visible';
import { saveJournalEntry, listJournalForContact } from '../journal/journal';
import { JournalEntryGoneError, JournalEntryHasPhotosError } from '../journal/own-entry';
import { NoteGoneError } from '../notes/notes';
import type { CommandActor } from './dispatch';

// The handlers of a member's own moments and notes, the description, the gender and circles, run for real over in-memory SQLite.

const clock: Clock = { now: () => Date.UTC(2026, 9, 8, 9) };
let counter = 0;
const ids: IdGenerator = { next: () => `01HZ${String(++counter).padStart(22, '0')}` };

let sqlite: Database;
let db: BunSQLiteDatabase<typeof schema>;
let services: AppServices;
let admin: AuthUser;
let handlers: ReturnType<typeof createCommandHandlers>;
let anna: string;

const actorOf = (user: { id: string; householdId: string }): CommandActor => ({
	userId: user.id,
	householdId: user.householdId,
	locale: 'en',
	isAdmin: false
});
const me = () => actorOf(admin);
const viewer = () => ({ id: admin.id, householdId: admin.householdId });
/** Somebody of the household who wrote nothing here. */
const other = () => ({ ...me(), userId: 'someone-else' });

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
		config: {
			...testConfig(),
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
	handlers = createCommandHandlers(services, services.offline);
	anna = await createContact(
		services.people.contactDeps,
		{ userId: admin.id, householdId: admin.householdId, defaultVisibility: 'shared', locale: 'en' },
		{ firstName: 'Anna', lastName: 'Muster' }
	);
});

const person = () => services.people.contactDeps.contacts.findByIdVisibleTo(viewer(), anna);
const entriesOfAnna = () => listJournalForContact(services.story.journalDeps, viewer(), anna);

async function writeEntry(body = 'A walk', title: string | null = null) {
	return saveJournalEntry(
		services.story.journalDeps,
		{ userId: admin.id, householdId: admin.householdId, defaultVisibility: 'shared' },
		{ contactId: anna, entryDate: '2026-10-01', body, title }
	);
}

describe('journal.edit', () => {
	it('rewords the author’s own moment and keeps its day', async () => {
		const entryId = await writeEntry();
		await handlers['journal.edit'](me(), {
			contactId: anna,
			entryId,
			body: ' A long walk ',
			title: null
		});
		expect(await entriesOfAnna()).toMatchObject([
			{ id: entryId, body: 'A long walk', entryDate: '2026-10-01' }
		]);
	});

	it('refuses a moment somebody else wrote and leaves it as it was', async () => {
		const entryId = await writeEntry();
		await expect(
			handlers['journal.edit'](other(), { contactId: anna, entryId, body: 'x', title: null })
		).rejects.toBeInstanceOf(JournalEntryGoneError);
		expect((await entriesOfAnna())[0]?.body).toBe('A walk');
	});

	it('refuses a person the member does not see', async () => {
		const entryId = await writeEntry();
		await expect(
			handlers['journal.edit'](me(), { contactId: 'nobody', entryId, body: 'x', title: null })
		).rejects.toBeInstanceOf(ContactGoneError);
	});
});

describe('journal.remove', () => {
	it('removes the author’s own moment', async () => {
		const entryId = await writeEntry();
		expect(await handlers['journal.remove'](me(), { contactId: anna, entryId })).toEqual({
			entryId
		});
		expect(await entriesOfAnna()).toEqual([]);
	});

	it('does not remove a moment somebody else wrote, even for an admin', async () => {
		const entryId = await writeEntry();
		await expect(
			handlers['journal.remove']({ ...other(), isAdmin: true }, { contactId: anna, entryId })
		).rejects.toBeInstanceOf(JournalEntryGoneError);
		expect(await entriesOfAnna()).toHaveLength(1);
	});

	it('keeps a moment that holds a photo', async () => {
		const entryId = await writeEntry();
		sqlite
			.query(
				`INSERT INTO photo (id, household_id, journal_entry_id, created_by, file_path, thumb_path, mime, size_bytes, width, height) VALUES ('p1', ?, ?, ?, 'f', 't', 'image/jpeg', 1, 1, 1)`
			)
			.run(admin.householdId, entryId, admin.id);
		await expect(
			handlers['journal.remove'](me(), { contactId: anna, entryId })
		).rejects.toBeInstanceOf(JournalEntryHasPhotosError);
		expect(await entriesOfAnna()).toHaveLength(1);
	});

	it('refuses a person the member does not see', async () => {
		const entryId = await writeEntry();
		await expect(
			handlers['journal.remove'](me(), { contactId: 'nobody', entryId })
		).rejects.toBeInstanceOf(ContactGoneError);
	});
});

describe('note.edit', () => {
	const noteOf = async () =>
		(await services.notes.noteDeps.notes.listForContactVisibleTo(viewer(), anna))[0];

	it('rewrites the author’s note and refuses one it does not find', async () => {
		const { noteId } = await handlers['note.add'](me(), {
			contactId: anna,
			body: 'Likes tea',
			visibility: 'shared',
			isPinned: false
		});
		await handlers['note.edit'](me(), {
			contactId: anna,
			noteId,
			body: 'Likes coffee',
			title: null
		});
		expect((await noteOf())?.body).toBe('Likes coffee');
		await expect(
			handlers['note.edit'](other(), { contactId: anna, noteId, body: 'x', title: null })
		).rejects.toBeInstanceOf(NoteGoneError);
		expect((await noteOf())?.body).toBe('Likes coffee');
		await expect(
			handlers['note.edit'](me(), { contactId: 'nobody', noteId, body: 'x', title: null })
		).rejects.toBeInstanceOf(ContactGoneError);
	});
});

describe('contact.describe', () => {
	it('sets the description', async () => {
		await handlers['contact.describe'](me(), { contactId: anna, description: ' Neighbour ' });
		expect((await person())?.description).toBe('Neighbour');
	});

	it('refuses a person the member does not see', async () => {
		await expect(
			handlers['contact.describe'](me(), { contactId: 'nobody', description: 'x' })
		).rejects.toBeInstanceOf(ContactGoneError);
	});
});

describe('contact.setGender', () => {
	it('sets the gender and clears it with null', async () => {
		await handlers['contact.setGender'](me(), { contactId: anna, gender: 'female' });
		expect((await person())?.gender).toBe('female');
		await handlers['contact.setGender'](me(), { contactId: anna, gender: null });
		expect((await person())?.gender).toBeNull();
	});

	it('refuses a person the member does not see', async () => {
		await expect(
			handlers['contact.setGender'](me(), { contactId: 'nobody', gender: 'male' })
		).rejects.toBeInstanceOf(ContactGoneError);
	});
});

describe('circle.create, circle.rename and circle.setRole', () => {
	const circleOf = (id: string) => services.circles.circles.getVisibleTo(viewer(), id);

	it('creates a shared circle the household sees, and refuses a blank name', async () => {
		const { circleId } = await handlers['circle.create'](me(), { name: 'Choir' });
		expect(await circleOf(circleId)).toMatchObject({ name: 'Choir', visibility: 'shared' });
		await expect(handlers['circle.create'](me(), { name: '  ' })).rejects.toBeInstanceOf(
			BlankCircleNameError
		);
	});

	it('renames a circle and keeps its kind, and refuses one that is not there', async () => {
		const { circleId } = await handlers['circle.create'](me(), { name: 'Choir' });
		await handlers['circle.rename'](me(), { circleId, name: 'Big Choir' });
		expect(await circleOf(circleId)).toMatchObject({ name: 'Big Choir', kind: 'other' });
		await expect(
			handlers['circle.rename'](me(), { circleId: 'gone', name: 'X' })
		).rejects.toBeInstanceOf(CircleGoneError);
	});

	it('gives a member a role and refuses a person the member does not see', async () => {
		const { circleId } = await handlers['circle.create'](me(), { name: 'Choir' });
		await handlers['circle.join'](me(), {
			contactId: anna,
			circleName: 'Choir',
			role: null,
			circleId
		});
		await handlers['circle.setRole'](me(), { contactId: anna, circleId, role: 'Alto' });
		const members = await services.circles.memberRoleDeps.memberships.listMembersVisibleTo(
			viewer(),
			circleId
		);
		expect(members.find((one) => one.contactId === anna)?.role).toBe('Alto');
		await expect(
			handlers['circle.setRole'](me(), { contactId: 'nobody', circleId, role: 'Bass' })
		).rejects.toBeInstanceOf(ContactGoneError);
	});
});
