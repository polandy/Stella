import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Clock } from '../clock';
import { createDrizzleOwnPersonReads } from '../db/own-person-reads';
import { createDrizzlePlanRepository } from '../db/plan-repository';
import type * as schema from '../db/schema';
import type { PlanDeps } from '../domain/plans/plans';
import type { IdGenerator } from '../id';

// The `plans` context (docs/dev/08 §8.3, docs/dev/02 §2.27).
export interface PlanServices {
	planDeps: PlanDeps;
}

export interface PlanWiring {
	db: BunSQLiteDatabase<typeof schema>;
	clock: Clock;
	ids: IdGenerator;
	/** Whom an idea may be noted on; the people context owns the repository. */
	contacts: PlanDeps['contacts'];
}

export function createPlanServices({ db, clock, ids, contacts }: PlanWiring): PlanServices {
	return {
		planDeps: {
			plans: createDrizzlePlanRepository(db),
			ownPeople: createDrizzleOwnPersonReads(db),
			contacts,
			ids,
			clock
		}
	};
}
