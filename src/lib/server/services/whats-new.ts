import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type * as schema from '../db/schema';
import { createDrizzleWhatsNewSeenStore } from '../db/whats-new-seen-store';
import type { RunningBuild, WhatsNewDeps } from '../domain/household/whats-new';

// The `whatsNew` context (docs/dev/08 §8.3, docs/dev/09 §9.4).
export interface WhatsNewServices {
	whatsNewDeps: WhatsNewDeps;
}

export interface WhatsNewWiring {
	db: BunSQLiteDatabase<typeof schema>;
	/** The running build, read on each use. */
	build: () => RunningBuild;
}

export function createWhatsNewServices({ db, build }: WhatsNewWiring): WhatsNewServices {
	return { whatsNewDeps: { seen: createDrizzleWhatsNewSeenStore(db), build } };
}
