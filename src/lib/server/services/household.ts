import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Clock } from '../clock';
import { createDrizzleAttentionRepository } from '../db/attention-repository';
import { createDrizzleHouseholdRepository } from '../db/household-repository';
import { createDrizzleMemberAccountRepository } from '../db/member-account-repository';
import { createDrizzleMemberRepository } from '../db/member-repository';
import { createDrizzlePrivateEntryReads } from '../db/private-entry-reads';
import type * as schema from '../db/schema';
import { createDrizzleSearchRepository } from '../db/search-repository';
import type { AttentionRepository } from '../domain/attention/last-touched';
import type { DescriptionFormDeps } from '../domain/household/description-form';
import type { MemberDeps, MemberRepository } from '../domain/household/members';
import type { MemberAccountDeps } from '../domain/household/remove-member';
import type { PrivateEntryReads } from '../domain/household/private-entries';
import type { SearchDeps, SearchRepository } from '../domain/search/search';
import type { IdGenerator } from '../id';

// The `household` context (docs/dev/08 §8.3): household-wide reads (members, search, attention list) and removing a member.
export interface HouseholdServices {
	/** The household's members, for putting a name on what each of them wrote (docs/dev/02 §2.23). */
	members: MemberRepository;
	/** The one search repository: the search page and the import API's people lookup. */
	search: SearchRepository;
	/** The latest day anything was recorded about each person, for the People list (docs/dev/02 §2.2). */
	attention: AttentionRepository;
	/** Whether a member has written anything private, for the device-unlock hint (docs/dev/02 §2.10.1). */
	privateEntries: PrivateEntryReads;
	memberDeps: MemberDeps;
	/** The Members page in Settings: the accounts, and removing one (docs/dev/02 §2.1). */
	memberAccountDeps: MemberAccountDeps;
	searchDeps: SearchDeps;
	/** The household's form for a description (docs/dev/02 §2.28.17). */
	descriptionFormDeps: DescriptionFormDeps;
}

export interface HouseholdWiring {
	db: BunSQLiteDatabase<typeof schema>;
	ids: IdGenerator;
	clock: Clock;
}

export function createHouseholdServices({ db, ids, clock }: HouseholdWiring): HouseholdServices {
	const members = createDrizzleMemberRepository(db);
	const search = createDrizzleSearchRepository(db);
	const attention = createDrizzleAttentionRepository(db);

	return {
		members,
		search,
		attention,
		privateEntries: createDrizzlePrivateEntryReads(db),
		memberDeps: { members },
		memberAccountDeps: { accounts: createDrizzleMemberAccountRepository(db), ids, clock },
		searchDeps: { search },
		descriptionFormDeps: { households: createDrizzleHouseholdRepository(db) }
	};
}
