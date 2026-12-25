import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Clock } from '../clock';
import { createCommandHandlers, type HandlerContexts } from '../commands/handlers';
import { createDrizzleChangeSetRepository } from '../db/change-set-repository';
import { createDrizzleCommandReceiptRepository } from '../db/command-receipt-repository';
import { createDrizzleEntryOwnership } from '../db/entry-ownership';
import type * as schema from '../db/schema';
import { CHANGE_SET_RETENTION_MS } from '../domain/change-sets/store';
import {
	RECEIPT_RETENTION_MS,
	type CommandDeps,
	type CommandReceiptRepository
} from '../domain/commands/dispatch';
import type { EntryOwnership } from '../domain/commands/photos';

// The `offline` context (docs/dev/08 §8.3, docs/dev/04 §4.11.2): the command dispatcher every change goes through; its handlers call into the other contexts.
export interface OfflineServices {
	receipts: CommandReceiptRepository;
	entries: EntryOwnership;
	/** What `dispatchCommand` and `receiveQueued` take. */
	commandDeps: CommandDeps;
	/** Deletes the receipts older than `RECEIPT_RETENTION_MS`; run at start. Returns how many went. */
	pruneReceipts(): Promise<number>;
	/** Deletes the change sets older than `CHANGE_SET_RETENTION_MS`; run at start. Returns how many went. */
	pruneChangeSets(): Promise<number>;
}

export interface OfflineWiring {
	db: BunSQLiteDatabase<typeof schema>;
	clock: Clock;
	contexts: HandlerContexts;
}

export function createOfflineServices({ db, clock, contexts }: OfflineWiring): OfflineServices {
	const receipts = createDrizzleCommandReceiptRepository(db);
	const entries = createDrizzleEntryOwnership(db);
	const changeSets = createDrizzleChangeSetRepository(db);
	return {
		receipts,
		entries,
		pruneReceipts: () => receipts.pruneBefore(clock.now() - RECEIPT_RETENTION_MS),
		pruneChangeSets: () => changeSets.pruneBefore(clock.now() - CHANGE_SET_RETENTION_MS),
		commandDeps: {
			receipts,
			clock,
			handlers: createCommandHandlers(contexts, { receipts, entries })
		}
	};
}
