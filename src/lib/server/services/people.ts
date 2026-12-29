import type { Logger } from '../log/logger';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { AccountRepository } from '../auth/accounts';
import type { Clock } from '../clock';
import { createDrizzleContactDirectoryReads } from '../db/contact-directory-reads';
import { createDrizzleContactNameReads } from '../db/contact-name-reads';
import { createDrizzleContactRepository } from '../db/contact-repository';
import { createDrizzleNameCandidateReads } from '../db/name-candidate-reads';
import { createDrizzlePeopleStampReads } from '../db/people-stamp-reads';
import { createDrizzlePersonContextReads } from '../db/person-context-reads';
import type * as schema from '../db/schema';
import { createDrizzlePersonStandingReads } from '../db/person-standing-reads';
import { createDrizzleSurnameDismissalRepository } from '../db/suggestion-dismissal-repository';
import { createDrizzleSurnameFacts } from '../db/surname-facts';
import type { ContactNameDeps, ContactNameReads } from '../domain/contacts/contact-names';
import type { ContactDeps, ContactRepository } from '../domain/contacts/contacts';
import type { ContactDirectoryDeps, ContactDirectoryReads } from '../domain/contacts/directory';
import type {
	LastNameDeps,
	SurnameDismissalDeps,
	SurnameReviewDeps
} from '../domain/contacts/last-names';
import type { NameDeps } from '../domain/contacts/name-parts';
import type { WithoutLastNameDeps } from '../domain/contacts/without-last-name';
import type { PeopleStampDeps } from '../domain/contacts/people-stamp';
import type { DeleteContactDeps, PersonStandingReads } from '../domain/contacts/remove-contact';
import type { PersonContextDeps } from '../domain/contacts/person-context';
import type { SuggestionDeps } from '../domain/contacts/suggestions';
import type { SelfContactDeps } from '../domain/household/self-contact';
import type { NamesakeContextDeps } from '../domain/mentions/namesake-context';
import type { IdGenerator } from '../id';

// The `people` context (docs/dev/08 §8.3): contacts, names and surnames, namesakes, quick-add; the record's writes and the lists are separate ports.
export interface PeopleServices {
	/** The contact record's writes and one-record reads: every context writes through this one. */
	contacts: ContactRepository;
	/** The people lists, for a context that offers the household's people (mentions, matching). */
	directory: ContactDirectoryReads;
	/** The names a page resolves, for a context that names the people it mentions. */
	contactNames: ContactNameReads;
	contactDeps: ContactDeps;
	contactDirectoryDeps: ContactDirectoryDeps;
	contactNameDeps: ContactNameDeps;
	deleteContactDeps: DeleteContactDeps;
	nameDeps: NameDeps;
	lastNameDeps: LastNameDeps;
	surnameReviewDeps: SurnameReviewDeps;
	surnameDismissalDeps: SurnameDismissalDeps;
	withoutLastNameDeps: WithoutLastNameDeps;
	personContextDeps: PersonContextDeps;
	/** What a refused `@Thomas` names each Thomas by, a namesake with nothing typed included. */
	namesakeContextDeps: NamesakeContextDeps;
	peopleStampDeps: PeopleStampDeps;
	selfContactDeps: SelfContactDeps;
	suggestionDeps: SuggestionDeps;
	/** What a delete loses and a merge brings across. */
	standings: PersonStandingReads;
}

export interface PeopleWiring {
	db: BunSQLiteDatabase<typeof schema>;
	clock: Clock;
	ids: IdGenerator;
	/** The auth context's repository: which contact a member is lives on their account. */
	accounts: AccountRepository;
	/** The kinship a surname proposal follows; the relationships context owns the read model. */
	kinship: SurnameReviewDeps['kinship'];
	/** Where a deleted person's photo bytes are unlinked; the media context owns the store. */
	media: DeleteContactDeps['photoFiles'];
	log: Pick<Logger, 'error'>;
}

export function createPeopleServices({
	db,
	clock,
	ids,
	accounts,
	kinship,
	media,
	log
}: PeopleWiring): PeopleServices {
	const contacts = createDrizzleContactRepository(db);
	const directory = createDrizzleContactDirectoryReads(db);
	const contactNames = createDrizzleContactNameReads(db);
	const surnameDismissals = createDrizzleSurnameDismissalRepository(db);
	const contactDeps: ContactDeps = { contacts, ids, clock };
	const nameDeps: NameDeps = { names: contacts, clock, ids };
	const personContextDeps: PersonContextDeps = {
		contextReads: createDrizzlePersonContextReads(db)
	};

	return {
		contacts,
		directory,
		contactNames,
		contactDeps,
		contactDirectoryDeps: { directory },
		contactNameDeps: { contactNames },
		deleteContactDeps: { ...contactDeps, photoFiles: media, log },
		nameDeps,
		lastNameDeps: nameDeps,
		surnameReviewDeps: {
			surnames: createDrizzleSurnameFacts(db),
			kinship,
			surnameDismissals
		},
		surnameDismissalDeps: { names: contacts, surnameDismissals, ids, clock },
		withoutLastNameDeps: { withoutLastName: contacts, clock },
		personContextDeps,
		namesakeContextDeps: {
			...personContextDeps,
			selfContactOf: async (userId) => (await accounts.findById(userId))?.selfContactId ?? null,
			clock
		},
		standings: createDrizzlePersonStandingReads(db),
		peopleStampDeps: { stamps: createDrizzlePeopleStampReads(db) },
		selfContactDeps: { contacts, accounts },
		suggestionDeps: { candidates: createDrizzleNameCandidateReads(db) }
	};
}
