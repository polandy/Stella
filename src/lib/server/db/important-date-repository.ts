import { and, eq, inArray, isNotNull, isNull, notInArray, or } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { contactBrowsableBy, contactVisibleTo } from '../access/query-scoping';
import type { Viewer } from '../access/visibility';
import type { BirthValueStore } from '../domain/change-sets/inverses';
import type { BirthdayStore } from '../domain/contacts/birthday';
import type { ImportantDateRepository, NewImportantDate } from '../domain/dates/important-dates';
import type { UpcomingSource } from '../domain/dates/upcoming';
import { storedBirth } from '../domain/contacts/stored-birth';
import { profileBirth } from './profile-birth';
import type * as schema from './schema';
import { contact, importantDate } from './schema';
import { DAY_PRECISIONS } from '../../dates/partial-date';

// Drizzle adapter for the ImportantDateRepository port, scoped by the contact's `contactVisibleTo`; the birthday among the sources is the profile's, its switch the reminder (ADR-152).

const NO_BIRTH_DATE = storedBirth({ birthDate: null, birthDatePrecision: 'full' });

/** SQLite has no boolean; these columns are 0/1. */
const asBool = (value: number) => value === 1;

const asRow = (date: NewImportantDate) => ({
	...date,
	recursYearly: date.recursYearly ? 1 : 0,
	remind: date.remind ? 1 : 0
});

export function createDrizzleImportantDateRepository(
	db: BunSQLiteDatabase<typeof schema>
): ImportantDateRepository {
	const columns = {
		id: importantDate.id,
		contactId: importantDate.contactId,
		kind: importantDate.kind,
		label: importantDate.label,
		date: importantDate.date,
		recursYearly: importantDate.recursYearly,
		remind: importantDate.remind,
		createdAt: importantDate.createdAt,
		updatedAt: importantDate.updatedAt
	};

	// A birth year alone (`year`/`age`), which a day or a new estimate may replace.
	const namesNoDay = notInArray(profileBirth.birthDatePrecision, [...DAY_PRECISIONS]);

	return {
		async insert(d: NewImportantDate) {
			db.insert(importantDate).values(asRow(d)).run();
		},

		async setBirthYear(viewer: Viewer, contactId: string, year: string | null, updatedAt: number) {
			const seen = and(eq(contact.id, contactId), contactVisibleTo(viewer));
			// Beside a day without a year only the estimate changes (docs/dev/03 §3.4).
			const besideDay = db
				.update(contact)
				.set({ birthYearEstimate: year, updatedAt })
				.where(and(seen, eq(contact.birthDatePrecision, 'month_day'), isNotNull(contact.birthDate)))
				.returning({ id: contact.id })
				.all();
			if (besideDay.length > 0) return true;
			const alone = db
				.update(contact)
				.set(
					year === null
						? { ...NO_BIRTH_DATE, updatedAt }
						: { ...storedBirth({ birthDate: year, birthDatePrecision: 'age' }), updatedAt }
				)
				.where(and(seen, or(isNull(contact.birthDate), namesNoDay)))
				.returning({ id: contact.id })
				.all();
			return alone.length > 0;
		},

		async listForContactVisibleTo(viewer: Viewer, contactId: string) {
			const rows = db
				.select(columns)
				.from(importantDate)
				.innerJoin(contact, eq(importantDate.contactId, contact.id))
				.where(and(eq(importantDate.contactId, contactId), contactVisibleTo(viewer)))
				.orderBy(importantDate.date)
				.all();
			return rows.map((r) => ({
				...r,
				recursYearly: asBool(r.recursYearly),
				remind: asBool(r.remind)
			}));
		},

		async setRemind(contactId: string, dateId: string, remind: boolean, updatedAt: number) {
			const written = db
				.update(importantDate)
				.set({ remind: remind ? 1 : 0, updatedAt })
				.where(and(eq(importantDate.id, dateId), eq(importantDate.contactId, contactId)))
				.returning({ id: importantDate.id })
				.all();
			return written.length > 0;
		},

		async remove(contactId: string, dateId: string) {
			db.delete(importantDate)
				.where(and(eq(importantDate.id, dateId), eq(importantDate.contactId, contactId)))
				.run();
		},

		async listSourcesVisibleTo(viewer: Viewer): Promise<UpcomingSource[]> {
			const explicit = db
				.select({
					...columns,
					contactName: contact.displayName,
					avatarPhotoId: contact.avatarPhotoId,
					isDeceased: contact.isDeceased
				})
				.from(importantDate)
				.innerJoin(contact, eq(importantDate.contactId, contact.id))
				.where(contactBrowsableBy(viewer))
				.all();

			const born = db
				.select({
					contactId: contact.id,
					contactName: contact.displayName,
					avatarPhotoId: contact.avatarPhotoId,
					isDeceased: contact.isDeceased,
					birthDate: contact.birthDate,
					muted: contact.birthdayMuted
				})
				.from(contact)
				.where(
					and(
						contactBrowsableBy(viewer),
						isNotNull(contact.birthDate),
						inArray(contact.birthDatePrecision, [...DAY_PRECISIONS])
					)
				)
				.all();

			return [
				...born.map((b): UpcomingSource => ({
					dateId: null,
					contactId: b.contactId,
					contactName: b.contactName,
					avatarPhotoId: b.avatarPhotoId,
					isDeceased: asBool(b.isDeceased),
					kind: 'birthday',
					label: null,
					date: b.birthDate!,
					recursYearly: true,
					remind: !asBool(b.muted)
				})),
				...explicit.map((e): UpcomingSource => ({
					dateId: e.id,
					contactId: e.contactId,
					contactName: e.contactName,
					avatarPhotoId: e.avatarPhotoId,
					isDeceased: asBool(e.isDeceased),
					kind: e.kind,
					label: e.label,
					date: e.date,
					recursYearly: asBool(e.recursYearly),
					remind: asBool(e.remind)
				}))
			];
		},

		async listBirthEstimatesVisibleTo(viewer: Viewer) {
			return db
				.select({
					contactId: contact.id,
					year: profileBirth.birthDate,
					isDeceased: contact.isDeceased
				})
				.from(contact)
				.where(
					and(
						contactBrowsableBy(viewer),
						isNotNull(profileBirth.birthDate),
						notInArray(profileBirth.birthDatePrecision, [...DAY_PRECISIONS])
					)
				)
				.all()
				.map((row) => ({
					contactId: row.contactId,
					year: row.year!,
					isDeceased: asBool(row.isDeceased)
				}));
		}
	};
}

/** Drizzle adapter for the BirthValueStore port: the contact's birth columns as they were. */
export function createDrizzleBirthValueStore(
	db: BunSQLiteDatabase<typeof schema>
): BirthValueStore {
	return {
		async putBack(viewer, contactId, { updatedAt, birthYearEstimate, ...birth }) {
			// Only beside a day without a year is the estimate a column of its own to put back (ADR-152).
			const besideDay = birth.birthDatePrecision === 'month_day' && { birthYearEstimate };
			db.update(contact)
				.set({ ...storedBirth(birth), ...besideDay, updatedAt })
				.where(and(eq(contact.id, contactId), contactVisibleTo(viewer)))
				.run();
		}
	};
}

/** Drizzle adapter for the BirthdayStore port: day, precision, estimate and switch in one write. */
export function createDrizzleBirthdayStore(db: BunSQLiteDatabase<typeof schema>): BirthdayStore {
	return {
		async writeBirthday(
			viewer,
			contactId,
			{ birthdayMuted, ...birth },
			updatedAt,
			expected,
			kept = []
		) {
			const seen = and(eq(contact.id, contactId), contactVisibleTo(viewer));
			return db.transaction((tx) => {
				const now = tx
					.select({ birthDate: contact.birthDate, birthYearEstimate: contact.birthYearEstimate })
					.from(contact)
					.where(seen)
					.get();
				if (!now) return 'gone' as const;
				if (
					now.birthDate !== expected.birthDate ||
					now.birthYearEstimate !== expected.birthYearEstimate
				) {
					return 'changed' as const;
				}
				tx.update(contact)
					.set({ ...birth, birthdayMuted: birthdayMuted ? 1 : 0, updatedAt })
					.where(seen)
					.run();
				for (const value of kept) {
					const times = { createdAt: updatedAt, updatedAt };
					const date = { ...value, ...times, contactId, kind: 'custom' as const, remind: false };
					tx.insert(importantDate).values(asRow(date)).run();
				}
				return 'written' as const;
			});
		}
	};
}
