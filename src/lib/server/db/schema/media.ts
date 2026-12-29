import { sql } from 'drizzle-orm';
import {
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	uniqueIndex
} from 'drizzle-orm/sqlite-core';
import { monthDayOf, now, type Visibility } from './columns';
import { household, user } from './household';
import { contact } from './people';
import { journalEntry } from './story';

export const photo = sqliteTable(
	'photo',
	{
		id: text('id').primaryKey(),
		householdId: text('household_id')
			.notNull()
			.references(() => household.id, { onDelete: 'cascade' }),
		contactId: text('contact_id').references(() => contact.id, { onDelete: 'cascade' }),
		// A journal entry's photo (docs/dev/02 §2.20), removed with it by the repository: migration `0002` could not add a cascade (docs/dev/03 §photo).
		journalEntryId: text('journal_entry_id').references(() => journalEntry.id),
		// The avatar framing of that gallery photo (docs/dev/02 §2.14), never in the gallery; no foreign key, the repository removes it with its photo.
		framingOf: text('framing_of'),
		// A photo of that circle's gallery (docs/dev/02 §2.4.2); no foreign key since SQLite cannot add one with a cascade, so the repository removes it with the circle.
		circleId: text('circle_id'),
		// The role shown as picked, folded by case when matched; null = the circle as a whole, a cover candidate.
		circleRole: text('circle_role'),
		// The one picture of that stock item (docs/dev/02 §2.25.17); no foreign key as `circle_id`, the repository removes it with the item.
		giftStockItemId: text('gift_stock_item_id'),
		// A profile picture cut from that circle photo, now its own (docs/dev/02 §2.14), a reference not a copy; cleared by the repository when the group photo goes.
		cutFrom: text('cut_from'),
		// The chosen square, in the full-size picture's pixels, so choosing again starts there.
		cropX: real('crop_x'),
		cropY: real('crop_y'),
		cropSize: real('crop_size'),
		createdBy: text('created_by')
			.notNull()
			.references(() => user.id),
		visibility: text('visibility').$type<Visibility>().notNull().default('shared'),
		filePath: text('file_path').notNull(),
		thumbPath: text('thumb_path').notNull(),
		// A 1600 px rendition the grid and lightbox load; null when the full picture is already that small (docs/dev/02 §2.4.2).
		viewPath: text('view_path'),
		mime: text('mime').notNull(),
		width: integer('width'),
		height: integer('height'),
		sizeBytes: integer('size_bytes'),
		caption: text('caption'),
		takenAt: text('taken_at'),
		takenMonthDay: monthDayOf('taken_month_day', 'taken_at'),
		// When the household pinned it (docs/dev/02 §2.14), null if not; a moment, since pins show most recently pinned first.
		pinnedAt: integer('pinned_at'),
		createdAt: integer('created_at').notNull().default(now)
	},
	(t) => [
		index('photo_contact_idx').on(t.contactId),
		index('photo_journal_idx').on(t.journalEntryId),
		index('photo_framing_idx').on(t.framingOf),
		// One framing per photo and person: a group photo is cut once for each face on it.
		uniqueIndex('photo_framing_person_idx')
			.on(t.framingOf, t.contactId)
			.where(sql`${t.framingOf} IS NOT NULL`),
		index('photo_circle_idx').on(t.circleId),
		uniqueIndex('photo_stock_item_idx').on(t.giftStockItemId),
		// The photos taken on a day and month in every year, for *On this day* (docs/dev/02 §2.12.1).
		index('photo_taken_month_day_idx').on(t.takenMonthDay)
	]
);

/** An Immich photo a journal entry refers to, never a copy (docs/dev/04 ADR-132). */
export const journalImmichPhoto = sqliteTable(
	'journal_immich_photo',
	{
		journalEntryId: text('journal_entry_id')
			.notNull()
			.references(() => journalEntry.id, { onDelete: 'cascade' }),
		assetId: text('asset_id').notNull(),
		addedAt: integer('added_at').notNull().default(now)
	},
	(t) => [primaryKey({ columns: [t.journalEntryId, t.assetId] })]
);
