import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { RECEIPT_RETENTION_MS } from '../../commands/retention';
import type { Clock } from '../clock';
import { createCommandHandlers, type HandlerContexts } from '../commands/handlers';
import { createDrizzleChangeSetRepository } from '../db/change-set-repository';
import { createDrizzleCommandReceiptRepository } from '../db/command-receipt-repository';
import { createDrizzleEntryOwnership } from '../db/entry-ownership';
import type * as schema from '../db/schema';
import { pruneChangeSets } from '../domain/change-sets/change-sets';
import type { CommandDeps, CommandReceiptRepository } from '../domain/commands/dispatch';
import type { EntryOwnership } from '../domain/commands/photos';
import type { Logger } from '../log/logger';

// The `offline` context (docs/dev/08 §8.3, docs/dev/04 §4.11.2): the command dispatcher every change goes through; its handlers call into the other contexts.
export interface OfflineServices {
	receipts: CommandReceiptRepository;
	entries: EntryOwnership;
	/** What `dispatchCommand` and `receiveQueued` take; the graph's handlers also keep a moment's save as a change set. */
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
	log: Pick<Logger, 'error'>;
}

export function createOfflineServices({
	db,
	clock,
	contexts,
	log
}: OfflineWiring): OfflineServices {
	const receipts = createDrizzleCommandReceiptRepository(db);
	const entries = createDrizzleEntryOwnership(db);
	const changeSets = createDrizzleChangeSetRepository(db);
	const { media } = contexts.story.journalDeps;
	return {
		receipts,
		entries,
		pruneReceipts: () => receipts.pruneBefore(clock.now() - RECEIPT_RETENTION_MS),
		pruneChangeSets: () => pruneChangeSets({ changeSets, media, clock, log }),
		commandDeps: {
			receipts,
			clock,
			handlers: createCommandHandlers(contexts, { receipts, entries })
		}
	};
}
