import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Clock } from '../clock';
import { createDrizzleMentionedInRepository } from '../db/mentioned-in-repository';
import { createDrizzleNoteRepository } from '../db/note-repository';
import type * as schema from '../db/schema';
import type { MentionedInDeps, MentionedInRepository } from '../domain/mentions/mentioned-in';
import type { NoteDeps, NoteRepository } from '../domain/notes/notes';
import type { UnitOfWork } from '../domain/unit-of-work';
import type { IdGenerator } from '../id';

// The `notes` context (docs/dev/08 §8.3): notes on a person and the "Mentioned in" list over notes and journal entries.
export interface NoteServices {
	/** The one note repository: writing, listing and linking mentions read it. */
	notes: NoteRepository;
	/** The one "Mentioned in" read, over notes and journal entries alike. */
	mentionedIn: MentionedInRepository;
	noteDeps: NoteDeps & { uow: UnitOfWork };
	/** The passive list only reads, so it needs no clock or ids. */
	mentionedInDeps: MentionedInDeps;
}

export interface NoteWiring {
	db: BunSQLiteDatabase<typeof schema>;
	clock: Clock;
	ids: IdGenerator;
	/** Runs a use case in one transaction. */
	uow: UnitOfWork;
}

export function createNoteServices({ db, clock, ids, uow }: NoteWiring): NoteServices {
	const notes = createDrizzleNoteRepository(db);
	const mentionedIn = createDrizzleMentionedInRepository(db);

	return {
		notes,
		mentionedIn,
		noteDeps: { notes, ids, clock, uow },
		mentionedInDeps: { mentions: mentionedIn }
	};
}
