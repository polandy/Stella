import { beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { eq } from 'drizzle-orm';
import { drizzle, type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { migrate } from './migrate';
import { fixedClock, sequentialIds } from '../domain/testing';
import { addToJournalDay, editJournalEntry, saveJournalEntry } from '../domain/journal/journal';
import type { JournalRepository } from '../domain/journal/journal';
import { captureMoment } from '../domain/moments/moments';
import { editNote } from '../domain/notes/edit-note';
import type { NoteRepository } from '../domain/notes/notes';
import type { UnitOfWork } from '../domain/unit-of-work';
import { createDrizzleContactDirectoryReads } from './contact-directory-reads';
import { createDrizzleContactRepository } from './contact-repository';
import { createDrizzleKinshipGraphReads } from './kinship-graph-read';
import { createDrizzleJournalRepository } from './journal-repository';
import { createDrizzleNoteRepository } from './note-repository';
import * as schema from './schema';
import { createSqliteUnitOfWork } from './unit-of-work';

const H = 'household-1';
const U = 'user-1';
const DAY = '2026-09-03';
const author = { userId: U, householdId: H, defaultVisibility: 'shared' as const };

let db: BunSQLiteDatabase<typeof schema>;
let uow: UnitOfWork;

const boom = () => {
	throw new Error('second write failed');
};

beforeEach(() => {
	const sqlite = new Database(':memory:');
	sqlite.exec('PRAGMA foreign_keys = ON;');
	db = drizzle(sqlite, { schema });
	uow = createSqliteUnitOfWork(db, sqlite);
	migrate(db, { migrationsFolder: './drizzle' });
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user).values({ id: U, householdId: H, email: 'u@x.test', name: 'U' }).run();
	db.insert(schema.contact)
		.values({
			id: 'anna',
			householdId: H,
			createdBy: U,
			visibility: 'shared',
			displayName: 'Anna'
		})
		.run();
});

const contactIds = () => db.select({ id: schema.contact.id }).from(schema.contact).all();
const entries = () => db.select().from(schema.journalEntry).all();

function journalFailingIn(method: 'replaceMentions' | 'replaceTags'): JournalRepository {
	const ids = sequentialIds('e1', 'e2', 'e3');
	return { ...createDrizzleJournalRepository(db, ids), [method]: boom };
}

const dayDeps = (journal: JournalRepository) => ({
	journal,
	uow,
	ids: sequentialIds('e1', 'e2'),
	clock: fixedClock(1000)
});

describe('createSqliteUnitOfWork', () => {
	it('keeps what the work wrote when it finishes', async () => {
		await uow.run(async () => {
			db.insert(schema.household).values({ id: 'h2', name: 'Two' }).run();
		});
		expect(db.select().from(schema.household).all()).toHaveLength(2);
	});

	it('writes nothing when the work throws', async () => {
		await expect(
			uow.run(async () => {
				db.insert(schema.household).values({ id: 'h2', name: 'Two' }).run();
				throw new Error('refused');
			})
		).rejects.toThrow('refused');
		expect(db.select().from(schema.household).all()).toHaveLength(1);
	});

	it('joins a unit of work started inside another, so the outer failure undoes both', async () => {
		await expect(
			uow.run(async () => {
				await uow.run(async () => {
					db.insert(schema.household).values({ id: 'h2', name: 'Two' }).run();
				});
				throw new Error('outer failed');
			})
		).rejects.toThrow('outer failed');
		expect(db.select().from(schema.household).all()).toHaveLength(1);
	});

	it('turns a repository transaction inside it into a savepoint that the outer rollback undoes', async () => {
		await expect(
			uow.run(async () => {
				db.transaction((tx) => {
					tx.insert(schema.household).values({ id: 'h2', name: 'Two' }).run();
				});
				throw new Error('after the repository committed');
			})
		).rejects.toThrow('after the repository committed');
		expect(db.select().from(schema.household).all()).toHaveLength(1);
	});

	it('undoes only the savepoint when a repository transaction inside it rolls back', async () => {
		await uow.run(async () => {
			expect(() =>
				db.transaction((tx) => {
					tx.insert(schema.household).values({ id: 'h2', name: 'Two' }).run();
					tx.rollback();
				})
			).toThrow();
			db.insert(schema.household).values({ id: 'h3', name: 'Three' }).run();
		});
		expect(
			db
				.select({ id: schema.household.id })
				.from(schema.household)
				.all()
				.map((h) => h.id)
				.sort()
		).toEqual(['h3', H]);
	});

	it('starts a new transaction for the next run after a failed one', async () => {
		await uow.run(async () => boom()).catch(() => {});
		await uow.run(async () => {
			db.insert(schema.household).values({ id: 'h2', name: 'Two' }).run();
		});
		expect(db.select().from(schema.household).all()).toHaveLength(2);
	});
});

describe('one transaction per use case', () => {
	it('captureMoment leaves neither the new person nor the entry when its last write fails', async () => {
		const deps = {
			contacts: createDrizzleContactRepository(db),
			directory: createDrizzleContactDirectoryReads(db),
			kinship: createDrizzleKinshipGraphReads(db),
			journal: journalFailingIn('replaceMentions'),
			uow,
			ids: sequentialIds('p1', 'e1', 'e2', 'e3'),
			clock: fixedClock(1000)
		};
		await expect(
			captureMoment(
				deps,
				{ ...author, locale: 'en' },
				{
					body: 'Zoo with @JuliaMeier',
					entryDate: DAY,
					visibility: 'shared',
					newPeople: ['Julia Meier'],
					anchorId: 'anna'
				}
			)
		).rejects.toThrow('second write failed');
		expect(contactIds()).toEqual([{ id: 'anna' }]);
		expect(entries()).toEqual([]);
	});

	it('addToJournalDay leaves no entry when saving its tags fails', async () => {
		await expect(
			addToJournalDay(dayDeps(journalFailingIn('replaceTags')), author, {
				contactId: 'anna',
				entryDate: DAY,
				visibility: 'shared',
				title: null,
				body: 'Zoo #fun',
				mentionIds: []
			})
		).rejects.toThrow('second write failed');
		expect(entries()).toEqual([]);
	});

	it('addToJournalDay keeps the day as it was when appending fails', async () => {
		const real = createDrizzleJournalRepository(db, sequentialIds('e1'));
		await saveJournalEntry(dayDeps(real), author, {
			contactId: 'anna',
			entryDate: DAY,
			body: 'Morning'
		});
		await expect(
			addToJournalDay(dayDeps(journalFailingIn('replaceMentions')), author, {
				contactId: 'anna',
				entryDate: DAY,
				visibility: 'shared',
				title: null,
				body: 'Evening',
				mentionIds: []
			})
		).rejects.toThrow('second write failed');
		expect(entries().map((e) => e.body)).toEqual(['Morning']);
	});

	it('editJournalEntry keeps the old text when saving its mentions fails', async () => {
		const real = createDrizzleJournalRepository(db, sequentialIds('e1'));
		const id = await saveJournalEntry(dayDeps(real), author, {
			contactId: 'anna',
			entryDate: DAY,
			body: 'Before'
		});
		await expect(
			editJournalEntry(
				{ ...dayDeps(journalFailingIn('replaceMentions')) },
				{ userId: U, householdId: H },
				{ id, body: 'After', mentionIds: [], subjectIds: ['anna'] }
			)
		).rejects.toThrow('second write failed');
		expect(entries().map((e) => e.body)).toEqual(['Before']);
	});

	it('editNote keeps the old note when saving its mentions fails', async () => {
		const notes = createDrizzleNoteRepository(db);
		await notes.insert({
			id: 'n1',
			contactId: 'anna',
			createdBy: U,
			visibility: 'shared',
			title: null,
			body: 'Before',
			isPinned: false,
			createdAt: 1,
			updatedAt: 1
		});
		const failing: NoteRepository = { ...notes, replaceMentions: boom };
		await expect(
			editNote(
				{
					notes: failing,
					clock: fixedClock(1000),
					uow,
					directory: createDrizzleContactDirectoryReads(db)
				},
				{ userId: U, householdId: H },
				{ id: 'n1', body: 'After' }
			)
		).rejects.toThrow('second write failed');
		expect(
			db.select({ body: schema.note.body }).from(schema.note).where(eq(schema.note.id, 'n1')).all()
		).toEqual([{ body: 'Before' }]);
	});
});
