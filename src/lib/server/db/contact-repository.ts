import { and, eq, inArray, or, TransactionRollbackError } from 'drizzle-orm';
import { DeleteRevealsSurpriseError } from '../domain/contacts/remove-contact';
import { deletingGivesAway } from './surprise-groups';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { contactDeletableBy, contactVisibleTo } from '../access/query-scoping';
import type { Remover, Viewer } from '../access/visibility';
import type {
	Contact,
	ContactRepository,
	Death,
	MergeSide,
	NewContact,
	ProfilePatch
} from '../domain/contacts/contacts';
import { activityEntry, type ActivityOf } from '../domain/activity/activity';
import type { MergeableProfile } from '../domain/contacts/merge-profile';
import { storedBirth } from '../domain/contacts/stored-birth';
import { mergeContacts } from './contact-merge';
import type { NameWrite } from '../domain/contacts/name-parts';
import { readGender, type Gender } from '../../people/gender';
import type { Job } from '../../people/job';
import { replaceSubjectEverywhere } from './journal-subjects';
import { profileBirth } from './profile-birth';
import { recordedBirth } from './recorded-birth';
import type * as schema from './schema';
import {
	activityLog,
	contact as contactTable,
	gift,
	giftCoGiver,
	journalEntry,
	photo,
	user as userTable
} from './schema';

// Drizzle adapter for the ContactRepository port; reads and writes are scoped by `contactVisibleTo`; the lists are `contact-directory-reads.ts`, `contact-name-reads.ts` and `name-candidate-reads.ts`.

export { createDrizzleAddedPersonStore } from './added-person-store';
export { createDrizzlePersonValueStore } from './person-value-store';

/** The profile columns a merge combines (docs/dev/02 §2.2) — every one that can be empty. */
const mergeableColumns = {
	firstName: contactTable.firstName,
	lastName: contactTable.lastName,
	nickname: contactTable.nickname,
	prefix: contactTable.prefix,
	suffix: contactTable.suffix,
	formerName: contactTable.formerName,
	gender: contactTable.gender,
	pronouns: contactTable.pronouns,
	description: contactTable.description,
	avatarPhotoId: contactTable.avatarPhotoId,
	birthDate: contactTable.birthDate,
	birthDatePrecision: contactTable.birthDatePrecision,
	birthYearEstimate: contactTable.birthYearEstimate,
	birthdayMuted: contactTable.birthdayMuted,
	isDeceased: contactTable.isDeceased,
	deathDate: contactTable.deathDate,
	jobTitle: contactTable.jobTitle,
	company: contactTable.company,
	howWeMet: contactTable.howWeMet,
	metDate: contactTable.metDate,
	metPlace: contactTable.metPlace,
	withoutLastNameAt: contactTable.withoutLastNameAt
};

const contactColumns = {
	id: contactTable.id,
	householdId: contactTable.householdId,
	createdBy: contactTable.createdBy,
	visibility: contactTable.visibility,
	displayName: contactTable.displayName,
	avatarPhotoId: contactTable.avatarPhotoId,
	firstName: contactTable.firstName,
	lastName: contactTable.lastName,
	nickname: contactTable.nickname,
	formerName: contactTable.formerName,
	description: contactTable.description,
	howWeMet: contactTable.howWeMet,
	metDate: contactTable.metDate,
	metPlace: contactTable.metPlace,
	...profileBirth,
	recordedBirth,
	birthYearEstimate: contactTable.birthYearEstimate,
	birthdayMuted: contactTable.birthdayMuted,
	gender: contactTable.gender,
	jobTitle: contactTable.jobTitle,
	company: contactTable.company,
	isDeceased: contactTable.isDeceased,
	deathDate: contactTable.deathDate,
	archivedAt: contactTable.archivedAt,
	createdAt: contactTable.createdAt,
	updatedAt: contactTable.updatedAt
};

export function createDrizzleContactRepository(
	db: BunSQLiteDatabase<typeof schema>
): ContactRepository {
	/** Write `values` when the viewer sees the contact and say whether it did; the rule is in the statement, so a person made private since the read is not written (docs/dev/03 §3.7). */
	function writeVisible(
		viewer: Viewer,
		id: string,
		values: Partial<typeof contactTable.$inferInsert>,
		on: Pick<BunSQLiteDatabase<typeof schema>, 'update'> = db
	): boolean {
		const written = on
			.update(contactTable)
			.set(values)
			.where(and(eq(contactTable.id, id), contactVisibleTo(viewer)))
			.returning({ id: contactTable.id })
			.all();
		return written.length > 0;
	}

	return {
		async insert(contact: NewContact) {
			db.insert(contactTable)
				.values({ ...contact, ...storedBirth(contact) })
				.run();
		},

		async findByIdVisibleTo(viewer: Viewer, id: string): Promise<Contact | null> {
			const row = db
				.select(contactColumns)
				.from(contactTable)
				.where(and(eq(contactTable.id, id), contactVisibleTo(viewer)))
				.get();
			// SQLite has no boolean and the column predates the three genders; the domain works with a boolean and one of the three or nothing.
			return row
				? {
						...row,
						isDeceased: row.isDeceased === 1,
						birthdayMuted: row.birthdayMuted === 1,
						gender: readGender(row.gender)
					}
				: null;
		},

		async deleteDeletableBy(remover: Remover, id: string, audit: ActivityOf<'contact.deleted'>) {
			return db.transaction((tx) => {
				const found = tx
					.select({ id: contactTable.id, displayName: contactTable.displayName })
					.from(contactTable)
					.where(and(eq(contactTable.id, id), contactDeletableBy(remover)))
					.get();
				if (!found) return null;
				// Refused inside the transaction, before anything is written.
				if (deletingGivesAway(tx, remover.householdId, id)) throw new DeleteRevealsSurpriseError();

				// A moment about others too stays theirs; only one about this person alone goes.
				replaceSubjectEverywhere(tx, id, null, audit.createdAt);
				// Every photo of the contact and their entries goes first: `photo.journal_entry_id` has no cascade (docs/dev/03 §photo), so the delete would be refused, and the bytes must be unlinked.
				const journalPhotoIds = tx
					.select({ id: photo.id })
					.from(photo)
					.innerJoin(journalEntry, eq(photo.journalEntryId, journalEntry.id))
					.where(eq(journalEntry.contactId, id))
					.all()
					.map((row) => row.id);
				const files = tx
					.delete(photo)
					.where(
						or(
							eq(photo.contactId, id),
							journalPhotoIds.length > 0 ? inArray(photo.id, journalPhotoIds) : undefined
						)
					)
					.returning({ filePath: photo.filePath, thumbPath: photo.thumbPath })
					.all();

				// `user.self_contact_id` has no cascade (docs/dev/03 §user), so a member who said they are this person is let go explicitly.
				tx.update(userTable)
					.set({ selfContactId: null })
					.where(eq(userTable.selfContactId, id))
					.run();

				// A gift they gave or give keeps their name (§2.25.12); `gift.giver_contact_id` has no cascade.
				tx.update(gift)
					.set({ giverLeftName: found.displayName, giverContactId: null })
					.where(eq(gift.giverContactId, id))
					.run();

				tx.update(giftCoGiver)
					.set({ leftName: found.displayName, contactId: null })
					.where(eq(giftCoGiver.contactId, id))
					.run();

				tx.delete(contactTable).where(eq(contactTable.id, id)).run();
				// Same transaction as the delete: a removal with no trace is what the log exists to prevent (docs/dev/04 §4.9).
				tx.insert(activityLog).values(activityEntry(audit)).run();
				return files;
			});
		},

		async readForMerge(viewer: Viewer, keepId: string, mergedId: string) {
			const rows = db
				.select({
					...mergeableColumns,
					id: contactTable.id,
					householdId: contactTable.householdId,
					createdBy: contactTable.createdBy,
					displayName: contactTable.displayName,
					visibility: contactTable.visibility
				})
				.from(contactTable)
				.where(and(inArray(contactTable.id, [keepId, mergedId]), contactVisibleTo(viewer)))
				.all();
			const keep = rows.find((row) => row.id === keepId);
			const mergedAway = rows.find((row) => row.id === mergedId);
			if (!keep || !mergedAway) return null;

			const profileOf = (row: (typeof rows)[number]): MergeableProfile => ({
				firstName: row.firstName,
				lastName: row.lastName,
				nickname: row.nickname,
				prefix: row.prefix,
				suffix: row.suffix,
				formerName: row.formerName,
				gender: row.gender,
				pronouns: row.pronouns,
				description: row.description,
				avatarPhotoId: row.avatarPhotoId,
				birthDate: row.birthDate,
				birthDatePrecision: row.birthDatePrecision,
				birthYearEstimate: row.birthYearEstimate,
				// SQLite has no boolean; the domain works with one.
				birthdayMuted: row.birthdayMuted === 1,
				isDeceased: row.isDeceased === 1,
				deathDate: row.deathDate,
				jobTitle: row.jobTitle,
				company: row.company,
				howWeMet: row.howWeMet,
				metDate: row.metDate,
				metPlace: row.metPlace,
				withoutLastNameAt: row.withoutLastNameAt
			});

			const sideOf = (row: (typeof rows)[number]): MergeSide => ({
				access: {
					householdId: row.householdId,
					ownerId: row.createdBy,
					visibility: row.visibility
				},
				displayName: row.displayName,
				profile: profileOf(row)
			});

			return { keep: sideOf(keep), mergedAway: sideOf(mergedAway) };
		},

		async mergeMergeableBy(
			remover: Remover,
			keepId: string,
			mergedId: string,
			profile: MergeableProfile,
			audit: ActivityOf<'contact.merged'>,
			updatedAt: number
		) {
			return mergeContacts(db, remover, { keepId, mergedId, profile, audit, updatedAt });
		},

		async setArchived(viewer: Viewer, id: string, archivedAt: number | null) {
			return writeVisible(viewer, id, { archivedAt });
		},

		async updateProfile(viewer: Viewer, id: string, patch: ProfilePatch) {
			return writeVisible(viewer, id, {
				description: patch.description,
				updatedAt: patch.updatedAt
			});
		},

		async setGender(viewer: Viewer, id: string, gender: Gender | null, updatedAt: number) {
			return writeVisible(viewer, id, { gender, updatedAt });
		},

		async setJob(viewer: Viewer, id: string, job: Job, updatedAt: number) {
			return writeVisible(viewer, id, { ...job, updatedAt });
		},

		async setDeath(viewer: Viewer, id: string, death: Death, updatedAt: number) {
			const { isDeceased, deathDate } = death;
			return writeVisible(viewer, id, { isDeceased: isDeceased ? 1 : 0, deathDate, updatedAt });
		},

		async writeNames(
			viewer: Viewer,
			writes: readonly NameWrite[],
			audit: ActivityOf<'contact.renamed' | 'lastNames.given'> | null
		) {
			// One transaction: a batch of last names lands whole with its household line, or not at all, also when one person left the writer's sight (docs/dev/02 §2.2.4.4).
			try {
				db.transaction((tx) => {
					for (const { id, ...name } of writes) {
						if (!writeVisible(viewer, id, name, tx)) tx.rollback();
					}
					if (audit) tx.insert(activityLog).values(activityEntry(audit)).run();
				});
				return true;
			} catch (error) {
				if (error instanceof TransactionRollbackError) return false;
				throw error;
			}
		},

		async markWithoutLastName(viewer: Viewer, id: string, at: number | null) {
			return writeVisible(viewer, id, { withoutLastNameAt: at });
		}
	};
}
