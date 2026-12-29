import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { registerFirstAdmin, type AuthUser } from '../auth/accounts';
import { hashPassword, verifyPassword } from '../auth/password';
import type { Clock } from '../clock';
import { createDrizzleAccountRepository } from '../db/account-repository';
import { createDrizzleContactRepository } from '../db/contact-repository';
import * as schema from '../db/schema';
import { passThroughUnitOfWork } from '../domain/testing';
import { createContact } from '../domain/contacts/create-contact';
import { listMentionedIn } from '../domain/mentions/mentioned-in';
import { createNote, listNotesForContact, setNoteMentions } from '../domain/notes/notes';
import type { IdGenerator } from '../id';
import { createServices } from './app-services';
import { createNoteServices, type NoteWiring } from './notes';
import { testDb } from '../testing/test-db';
import { testConfig } from '../testing/test-config';

// The notes group over in-memory SQLite: a note shows on its person, and a person it names finds it under "Mentioned in".

const clock: Clock = { now: () => Date.UTC(2026, 9, 8, 9) };
let counter = 0;
const ids: IdGenerator = { next: () => `id-${++counter}` };

let sqlite: Database;
let db: BunSQLiteDatabase<typeof schema>;
let wiring: NoteWiring;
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
	wiring = { db, clock, ids, uow: passThroughUnitOfWork };
});

const viewerOf = (user: AuthUser) => ({ id: user.id, householdId: user.householdId });
const authorOf = (user: AuthUser) => ({
	userId: user.id,
	householdId: user.householdId,
	defaultVisibility: 'shared' as const
});

async function addPerson(firstName: string) {
	return createContact(
		{ contacts: createDrizzleContactRepository(db), ids, clock },
		{ ...authorOf(admin), locale: 'en' },
		{ firstName, lastName: 'Pollari' }
	);
}

describe('createNoteServices', () => {
	it('hands the note use-cases the one note repository the edge reads', () => {
		const notes = createNoteServices(wiring);
		expect(notes.noteDeps.notes).toBe(notes.notes);
	});

	it('hands the "Mentioned in" read the one mention repository the edge reads', () => {
		const notes = createNoteServices(wiring);
		expect(notes.mentionedInDeps.mentions).toBe(notes.mentionedIn);
	});

	it('wires the injected clock and ids', () => {
		const notes = createNoteServices(wiring);
		expect(notes.noteDeps.clock).toBe(clock);
		expect(notes.noteDeps.ids).toBe(ids);
	});

	it('shows a written note on its person and under "Mentioned in" on whom it names', async () => {
		const notes = createNoteServices(wiring);
		const anna = await addPerson('Anna');
		const ben = await addPerson('Ben');
		const noteId = await createNote(notes.noteDeps, authorOf(admin), {
			contactId: anna,
			body: 'Met Ben at the lake'
		});
		await setNoteMentions(notes.noteDeps, noteId, [ben]);

		const onAnna = await listNotesForContact(notes.noteDeps, viewerOf(admin), anna);
		expect(onAnna.map((note) => note.id)).toEqual([noteId]);
		const onBen = await listMentionedIn(notes.mentionedInDeps, viewerOf(admin), ben);
		expect(onBen.map((mention) => [mention.kind, mention.entryId])).toEqual([['note', noteId]]);
	});
});

describe('createServices', () => {
	it('groups the notes context under `notes`', () => {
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
		expect(services.notes.noteDeps.notes).toBe(services.notes.notes);
		expect(services.notes.noteDeps.clock).toBe(clock);
	});
});
