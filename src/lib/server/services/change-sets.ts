import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import {
	createDrizzleChangeSetRepository,
	createDrizzleInverseKeeper,
	createDrizzleProposalRepository
} from '../db/change-set-repository';
import {
	createDrizzleAddedPersonStore,
	createDrizzlePersonValueStore
} from '../db/contact-repository';
import { createDrizzleBirthValueStore } from '../db/important-date-repository';
import { createDrizzleOwnRowStore } from '../db/own-row-store';
import { createDrizzleRelatedRowStore } from '../db/related-row-store';
import type * as schema from '../db/schema';
import {
	createPersonFactReads,
	type PersonFactReadDeps
} from '../domain/assistant/person-fact-reads';
import type { ChangeSetDeps } from '../domain/change-sets/change-sets';
import type { ProposalRepository } from '../domain/change-sets/proposals';
import { CHANGE_SET_RETENTION_MS } from '../domain/change-sets/store';
import { removeUntouchedEntry, type JournalDeps } from '../domain/journal/journal';
import type { ExpectationReads } from '../domain/change-sets/expectations';
import type { InverseStores } from '../domain/change-sets/inverses';
import type { RelatedStores } from '../domain/change-sets/link-inverses';
import type { IdGenerator } from '../id';

// The `changeSets` context (docs/dev/02 §2.28.5): several commands applied together, and taken back together, through the offline context's handlers.
export interface ChangeSetServices {
	/** What `applyChangeSet` and `undoChangeSet` take. */
	changeSetDeps: ChangeSetDeps;
	/** The changes an MCP client proposed and has yet to confirm (§2.28.10). */
	proposals: ProposalRepository;
	/** Deletes the proposals expired and those confirmed a day ago; run at start. Returns how many went. */
	pruneProposals(): Promise<number>;
}

/** What the context is built from; the handlers are the offline context's. */
export interface ChangeSetWiring extends Pick<ChangeSetDeps, 'handlers' | 'uow' | 'clock' | 'log'> {
	db: BunSQLiteDatabase<typeof schema>;
	ids: IdGenerator;
	/** Where a set's moment is taken back through. */
	journal: Pick<JournalDeps, 'journal' | 'media' | 'ids' | 'clock'>;
	/** The other contexts' repositories an item is compared, and taken back, through. */
	reads: Omit<ExpectationReads, 'facts' | 'people' | 'moments'> &
		PersonFactReadDeps &
		Omit<
			InverseStores,
			| 'contacts'
			| 'births'
			| 'persons'
			| 'added'
			| 'ids'
			| 'related'
			| 'journal'
			| 'profiles'
			| 'circleWrites'
			| 'memberships'
			| 'own'
		> & {
			circleWrites: InverseStores['circleWrites'];
			profiles: InverseStores['profiles'];
			/** What a link put back is judged by. */
			relationships: RelatedStores['links'];
		};
}

/** Wires the `changeSets` context. */
export function createChangeSetServices(wiring: ChangeSetWiring): ChangeSetServices {
	const { db, clock, ids, uow, handlers, reads, journal, log } = wiring;
	const proposals = createDrizzleProposalRepository(db);
	const rows = createDrizzleRelatedRowStore(db);
	return {
		proposals,
		pruneProposals: () => proposals.prune(clock.now(), CHANGE_SET_RETENTION_MS),
		changeSetDeps: {
			changeSets: createDrizzleChangeSetRepository(db),
			inverses: createDrizzleInverseKeeper(db),
			moments: {
				removeUntouched: (actor, { entryId, digest, photos = [], immichAssetIds = [] }, media) =>
					removeUntouchedEntry(
						{ ...journal, media, log },
						{ id: actor.userId, householdId: actor.householdId, isAdmin: false },
						entryId,
						{ digest, photos, immichAssetIds }
					)
			},
			handlers,
			media: journal.media,
			reads: {
				...reads,
				people: reads.contacts.contacts,
				moments: journal.journal,
				facts: createPersonFactReads(reads)
			},
			stores: {
				...reads,
				contacts: reads.contacts.contacts,
				births: createDrizzleBirthValueStore(db),
				persons: createDrizzlePersonValueStore(db),
				added: createDrizzleAddedPersonStore(db),
				ids,
				journal: journal.journal,
				memberships: rows,
				own: createDrizzleOwnRowStore(db),
				related: {
					rows,
					circles: reads.related.circles,
					links: reads.relationships
				}
			},
			uow,
			clock,
			log
		}
	};
}
