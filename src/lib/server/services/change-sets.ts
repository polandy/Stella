import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import {
	createDrizzleChangeSetRepository,
	createDrizzleInverseKeeper
} from '../db/change-set-repository';
import {
	createDrizzleAddedPersonStore,
	createDrizzlePersonValueStore
} from '../db/contact-repository';
import { createDrizzleBirthValueStore } from '../db/important-date-repository';
import { createDrizzleRelatedRowStore } from '../db/related-row-store';
import type * as schema from '../db/schema';
import { createPersonFactReads, type PersonFactReadDeps } from '../domain/assistant/tools';
import type { ChangeSetDeps } from '../domain/change-sets/change-sets';
import type { ExpectationReads } from '../domain/change-sets/expectations';
import type { InverseStores } from '../domain/change-sets/inverses';
import type { RelatedStores } from '../domain/change-sets/link-inverses';
import type { IdGenerator } from '../id';

// The `changeSets` context (docs/dev/02 §2.28.5): several commands applied together, and taken back together, through the offline context's handlers.
export interface ChangeSetServices {
	/** What `applyChangeSet` and `undoChangeSet` take. */
	changeSetDeps: ChangeSetDeps;
}

/** What the context is built from; the handlers are the offline context's. */
export interface ChangeSetWiring extends Pick<ChangeSetDeps, 'handlers' | 'uow' | 'clock'> {
	db: BunSQLiteDatabase<typeof schema>;
	ids: IdGenerator;
	/** The other contexts' repositories an item is compared, and taken back, through. */
	reads: Omit<ExpectationReads, 'facts'> &
		PersonFactReadDeps &
		Omit<InverseStores, 'contacts' | 'births' | 'persons' | 'added' | 'ids' | 'related'> & {
			/** What a link put back is judged by. */
			relationships: RelatedStores['links'];
		};
}

/** Wires the `changeSets` context. */
export function createChangeSetServices(wiring: ChangeSetWiring): ChangeSetServices {
	const { db, clock, ids, uow, handlers, reads } = wiring;
	return {
		changeSetDeps: {
			changeSets: createDrizzleChangeSetRepository(db),
			inverses: createDrizzleInverseKeeper(db),
			handlers,
			reads: { ...reads, facts: createPersonFactReads(reads) },
			stores: {
				...reads,
				contacts: reads.contacts.contacts,
				births: createDrizzleBirthValueStore(db),
				persons: createDrizzlePersonValueStore(db),
				added: createDrizzleAddedPersonStore(db),
				ids,
				related: {
					rows: createDrizzleRelatedRowStore(db),
					circles: reads.related.circles,
					links: reads.relationships
				}
			},
			uow,
			clock
		}
	};
}
