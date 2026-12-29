import type { Logger } from '../log/logger';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Clock } from '../clock';
import { createDrizzleEntryTagReads } from '../db/entry-tag-reads';
import { createDrizzleInteractionRepository } from '../db/interaction-repository';
import { createDrizzleJournalRepository } from '../db/journal-repository';
import type * as schema from '../db/schema';
import type { InteractionDeps, InteractionRepository } from '../domain/interactions/interactions';
import type { JournalDeps, JournalRepository } from '../domain/journal/journal';
import type { EntryTagReads } from '../domain/journal/tags';
import type { CaptureMomentDeps } from '../domain/moments/moments';
import type { StoryDeps } from '../domain/story/story';
import type { UnitOfWork } from '../domain/unit-of-work';
import type { IdGenerator } from '../id';

// The `story` context (docs/dev/08 §8.3): journal entries, moments, touchpoints and the timeline beside other contexts' gifts, to-dos and outing ideas.
export interface StoryServices {
	/** The one journal repository: every journal use-case, capturing and the timeline read it. */
	journal: JournalRepository;
	/** The one interaction repository: logging, removing and the timeline read it. */
	interactions: InteractionRepository;
	/** The tags on entries, as a viewer may see them: the `#` picker and the journal filter. */
	entryTags: EntryTagReads;
	journalDeps: JournalDeps;
	interactionDeps: InteractionDeps;
	/** Capturing a moment writes a journal entry, creating anyone it names on the way. */
	captureMomentDeps: CaptureMomentDeps;
	/** The timeline only reads, so it needs no clock or ids. */
	storyDeps: StoryDeps;
}

export interface StoryWiring {
	db: BunSQLiteDatabase<typeof schema>;
	clock: Clock;
	ids: IdGenerator;
	/** Runs a use case in one transaction. */
	uow: UnitOfWork;
	/** Whom a moment names, and whom it creates; the people context owns the repository. */
	contacts: CaptureMomentDeps['contacts'];
	/** Whom a moment's handles can name; the people context owns the read model. */
	directory: CaptureMomentDeps['directory'];
	/** Who is linked already; the relationships context owns the read. */
	kinship: CaptureMomentDeps['kinship'];
	/** Where a deleted entry's photo bytes are unlinked; the media context owns the store. */
	media: JournalDeps['media'];
	/** The given and received gifts the story shows; the gifts context owns the repository. */
	gifts: StoryDeps['gifts'];
	/** The done to-dos the story shows; the todos context owns the repository. */
	todos: StoryDeps['todos'];
	/** The done outing ideas the story shows; the plans context owns the repository. */
	plans: StoryDeps['plans'];
	log: Pick<Logger, 'error'>;
}

export function createStoryServices({
	db,
	clock,
	ids,
	uow,
	contacts,
	directory,
	kinship,
	media,
	gifts,
	todos,
	plans,
	log
}: StoryWiring): StoryServices {
	const journal = createDrizzleJournalRepository(db, ids);
	const interactions = createDrizzleInteractionRepository(db);

	return {
		journal,
		interactions,
		entryTags: createDrizzleEntryTagReads(db),
		journalDeps: { journal, uow, media, ids, clock, log },
		interactionDeps: { interactions, ids, clock },
		captureMomentDeps: { contacts, directory, kinship, journal, uow, ids, clock },
		storyDeps: { journal, interactions, gifts, todos, plans }
	};
}
