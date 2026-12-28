import { sql } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { moveBirthdayRows, otherBirthdayName } from '../domain/dates/birthday-move';

// The half of migration 0060 that SQL cannot say (ADR-152): birthday rows into the profile, then the triggers that keep them out.

interface RawRow {
	id: string;
	contact_id: string;
	date: string;
	label: string | null;
	recurs_yearly: number;
	remind: number;
	created_at: number;
	updated_at: number;
}

interface RawProfile {
	birth_date: string | null;
	birth_date_precision: 'full' | 'month_day' | 'year';
	birth_year_estimate: string | null;
	locale: string | null;
}

const MUTED_WITHOUT_DAY = `new.birthday_muted NOT IN (0, 1)
	OR (new.birthday_muted = 1 AND (new.birth_date IS NULL OR new.birth_date_precision NOT IN ('full', 'month_day')))`;

const TRIGGERS = [
	`CREATE TRIGGER IF NOT EXISTS contact_birthday_muted_insert BEFORE INSERT ON contact
	WHEN ${MUTED_WITHOUT_DAY}
	BEGIN SELECT RAISE(ABORT, 'CHECK constraint failed: contact_birthday_muted'); END`,
	`CREATE TRIGGER IF NOT EXISTS contact_birthday_muted_update
	BEFORE UPDATE OF birth_date, birth_date_precision, birthday_muted ON contact
	WHEN ${MUTED_WITHOUT_DAY}
	BEGIN SELECT RAISE(ABORT, 'CHECK constraint failed: contact_birthday_muted'); END`,
	`CREATE TRIGGER IF NOT EXISTS important_date_kind_insert BEFORE INSERT ON important_date
	WHEN new.kind NOT IN ('anniversary', 'custom')
	BEGIN SELECT RAISE(ABORT, 'CHECK constraint failed: important_date_kind'); END`,
	`CREATE TRIGGER IF NOT EXISTS important_date_kind_update BEFORE UPDATE OF kind ON important_date
	WHEN new.kind NOT IN ('anniversary', 'custom')
	BEGIN SELECT RAISE(ABORT, 'CHECK constraint failed: important_date_kind'); END`
];

/** A card's text with its own `BDAY` lines left out; a grouped `item1.BDAY` stays (a known limit). */
export function withoutBirthday(vcard: string): string {
	const unfolded = vcard.replace(/\r?\n[ \t]/g, '');
	return unfolded
		.split(/\r?\n/)
		.filter((line) => !/^BDAY[;:]/i.test(line))
		.join('\r\n');
}

function moveAll<T extends Record<string, unknown>>(tx: BunSQLiteDatabase<T>, now: number): void {
	const rows = tx.all<RawRow>(
		sql`select id, contact_id, date, label, recurs_yearly, remind, created_at, updated_at
			from important_date where kind = 'birthday'`
	);
	const byPerson = Map.groupBy(rows, (row) => row.contact_id);
	for (const [contactId, own] of byPerson) {
		const [found] = tx.all<RawProfile>(
			sql`select c.birth_date, c.birth_date_precision, c.birth_year_estimate, u.locale_pref as locale
				from contact c left join user u on u.id = c.created_by where c.id = ${contactId}`
		);
		if (!found) continue;
		const moved = moveBirthdayRows(
			{
				birthDate: found.birth_date,
				birthDatePrecision: found.birth_date_precision,
				birthYearEstimate: found.birth_year_estimate,
				birthdayMuted: false
			},
			own.map((row) => ({
				id: row.id,
				date: row.date,
				label: row.label,
				recursYearly: row.recurs_yearly === 1,
				remind: row.remind === 1,
				updatedAt: row.updated_at
			})),
			otherBirthdayName(found.locale)
		);
		tx.run(sql`delete from important_date where contact_id = ${contactId} and kind = 'birthday'`);
		const { profile } = moved;
		// `updated_at` stays, as in 0059: undo compares it to see whether the person was changed.
		tx.run(sql`update contact set birth_date = ${profile.birthDate},
			birth_date_precision = ${profile.birthDatePrecision},
			birth_year_estimate = ${profile.birthYearEstimate},
			birthday_muted = ${profile.birthdayMuted ? 1 : 0}
			where id = ${contactId}`);
		for (const other of moved.others) {
			const createdAt = own.find((row) => row.id === other.id)?.created_at ?? now;
			tx.run(sql`insert into important_date
				(id, contact_id, kind, label, date, recurs_yearly, remind, created_at, updated_at)
				values (${other.id}, ${contactId}, 'custom', ${other.label}, ${other.date},
					${other.recursYearly ? 1 : 0}, 0, ${createdAt}, ${now})`);
		}
		forgetCardBirthday(tx, contactId);
	}
}

/** The card of a moved, linked person is read again in full, so another day on it is asked about (docs/dev/02 §2.16.3). */
function forgetCardBirthday<T extends Record<string, unknown>>(
	tx: BunSQLiteDatabase<T>,
	contactId: string
): void {
	const cards = tx.all<{ household_id: string; source: string; href: string; vcard: string }>(
		sql`select c.household_id, c.source, c.href, c.vcard from nextcloud_card c
			join contact_source_link l on l.household_id = c.household_id and l.source = c.source
				and l.external_uid = c.uid and l.state = 'linked'
			where l.contact_id = ${contactId}`
	);
	for (const card of cards) {
		tx.run(sql`update nextcloud_card set vcard = ${withoutBirthday(card.vcard)}, etag = ''
			where household_id = ${card.household_id} and source = ${card.source} and href = ${card.href}`);
		tx.run(sql`update nextcloud_sync set sync_token = null
			where household_id = ${card.household_id} and source = ${card.source}`);
	}
}

/** Runs after every migration: moves what birthday rows are left, all or nothing, and keeps new ones out; a database before 0060 is left alone. */
export function moveBirthdayRowsOnce<T extends Record<string, unknown>>(
	db: BunSQLiteDatabase<T>,
	now: number = Date.now()
): void {
	const columns = db.all<{ name: string }>(sql`select name from pragma_table_info('contact')`);
	if (!columns.some((column) => column.name === 'birthday_muted')) return;
	db.transaction((tx) => {
		moveAll(tx, now);
		// An undo step that would put a birthday row back can only fail now.
		tx.run(sql`update change_set set created_at = 0 where created_at <> 0
			and (inverse like '%"kind":"birthday"%' or inverse like ${'%\\"kind\\":\\"birthday\\"%'})`);
		for (const trigger of TRIGGERS) tx.run(sql.raw(trigger));
	});
}
