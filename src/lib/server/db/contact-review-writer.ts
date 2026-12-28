import { and, eq, inArray } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { contactBrowsableBy } from '../access/query-scoping';
import { storedBirth } from '../domain/contacts/stored-birth';
import type { Viewer } from '../access/visibility';
import {
	localizedActivityEntry,
	type ActivityOf,
	type ActivityWording
} from '../domain/activity/activity';
import { ContactGoneError } from '../domain/contacts/require-visible';
import type { ContactReviewWriter, ReviewWrite } from '../domain/import/contact-review';
import { writeSourceLinks } from './contact-source-repository';
import { writeImportPlan } from './import-repository';
import type * as schema from './schema';
import { activityLog, contact, contactField, contactTag } from './schema';
import { reuseOrAddTag } from './tag-columns';

// Drizzle adapter for the ContactReviewWriter port, one transaction (docs/dev/02 §2.16): the named people are checked first, so one made private or archived meanwhile refuses the whole review, then the new people, gains, answers and log.

type Db = BunSQLiteDatabase<typeof schema>;

export function createDrizzleContactReviewWriter(
	db: Db,
	wording: ActivityWording
): ContactReviewWriter {
	return {
		async applyReview(
			viewer: Viewer,
			write: ReviewWrite,
			audit: ActivityOf<'contacts.reviewed'> | null
		) {
			return db.transaction((tx) => {
				const created = new Set(write.newPeople.contacts.map((c) => c.id));
				const named = [
					...new Set([
						...write.completions.map((c) => c.personId),
						...write.links.flatMap((l) =>
							l.contactId && !created.has(l.contactId) ? [l.contactId] : []
						)
					])
				];
				if (named.length > 0) {
					const browsable = tx
						.select({ id: contact.id })
						.from(contact)
						.where(and(inArray(contact.id, named), contactBrowsableBy(viewer)))
						.all();
					if (browsable.length !== named.length) throw new ContactGoneError();
				}

				const inserted = writeImportPlan(tx, write.newPeople);

				for (const completion of write.completions) {
					const { birthDate, birthDatePrecision, ...rest } = completion.set;
					const birth =
						birthDate !== undefined && birthDatePrecision !== undefined
							? storedBirth({ birthDate, birthDatePrecision })
							: {};
					tx.update(contact)
						.set({ ...rest, ...birth, updatedAt: write.at })
						.where(eq(contact.id, completion.personId))
						.run();
					if (completion.fields.length > 0) tx.insert(contactField).values(completion.fields).run();
					for (const wanted of completion.tags) {
						const { id: tagId } = reuseOrAddTag(tx, {
							...wanted,
							householdId: viewer.householdId
						});
						tx.insert(contactTag)
							.values({ contactId: completion.personId, tagId })
							.onConflictDoNothing()
							.run();
					}
				}

				writeSourceLinks(tx, viewer.householdId, write.links);
				if (audit) tx.insert(activityLog).values(localizedActivityEntry(audit, wording)).run();
				return { people: inserted.contacts, completed: write.completions.length };
			});
		}
	};
}
