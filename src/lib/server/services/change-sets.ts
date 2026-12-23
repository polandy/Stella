import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { createDrizzleChangeSetRepository } from '../db/change-set-repository';
import type * as schema from '../db/schema';
import { createPersonFactReads, type PersonFactReadDeps } from '../domain/assistant/tools';
import type { ChangeSetDeps } from '../domain/change-sets/change-sets';
import type { ExpectationReads } from '../domain/change-sets/expectations';

// The `changeSets` context (docs/dev/02 §2.28.5): several commands applied together through the offline context's handlers.
export interface ChangeSetServices {
	/** What `applyChangeSet` takes. */
	changeSetDeps: ChangeSetDeps;
}

/** What the context is built from; the handlers are the offline context's. */
export interface ChangeSetWiring extends Pick<ChangeSetDeps, 'handlers' | 'uow' | 'clock'> {
	db: BunSQLiteDatabase<typeof schema>;
	/** The other contexts' reads an item is compared through, as the member. */
	reads: Omit<ExpectationReads, 'facts'> & PersonFactReadDeps;
}

/** Wires the `changeSets` context. */
export function createChangeSetServices(wiring: ChangeSetWiring): ChangeSetServices {
	const { db, clock, uow, handlers, reads } = wiring;
	return {
		changeSetDeps: {
			changeSets: createDrizzleChangeSetRepository(db),
			handlers,
			reads: { ...reads, facts: createPersonFactReads(reads) },
			uow,
			clock
		}
	};
}
