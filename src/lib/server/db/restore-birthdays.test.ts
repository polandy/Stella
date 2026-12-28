import { beforeEach, describe, expect, it } from 'bun:test';
import type { Database } from 'bun:sqlite';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Locale } from '../../i18n/locales';
import type { RestoreWarning } from '../domain/archive/restore-context';
import { planRestore } from '../domain/archive/restore';
import { moveBirthdayRows, otherBirthdayName } from '../domain/dates/birthday-move';
import { MOVE_CASES, type MoveCase } from '../domain/dates/birthday-move.fixture';
import { restoreTrail } from '../domain/testing';
import { fixedClock } from '../domain/testing/clock';
import { sequentialIds } from '../domain/testing/ids';
import { activityWording } from '../i18n/activity-wording';
import { testDb } from '../testing/test-db';
import { createDrizzleRestoreRepository } from './restore-repository';
import * as schema from './schema';

// An archive from before ADR-152 carries birthday rows; its import moves them by the migration's rule, to the same result.

const clock = fixedClock(Date.UTC(2026, 11, 28, 9));

let db: BunSQLiteDatabase<typeof schema>;
let sqlite: Database;
let trail: ReturnType<typeof restoreTrail>;

beforeEach(() => {
	({ db, sqlite } = testDb());
	trail = restoreTrail('h1', 'u1');
	db.insert(schema.household).values({ id: 'h1', name: 'H' }).run();
	db.insert(schema.user)
		.values({ id: 'u1', householdId: 'h1', email: 'u1@x.test', name: 'U', role: 'admin' })
		.run();
});

/** A person as an older archive wrote them: an estimate alone as precision `age`. */
function archived(c: MoveCase) {
	const { birthDate, birthDatePrecision, birthYearEstimate } = c.profile;
	const birth =
		birthDate === null && birthYearEstimate !== null
			? { birth_date: birthYearEstimate, birth_date_precision: 'age' }
			: { birth_date: birthDate, birth_date_precision: birthDatePrecision };
	return {
		id: c.id,
		display_name: c.id,
		...birth,
		// An archive has no time of change, so its rows go in the order they were changed.
		important_dates: [...c.rows]
			.sort((a, b) => a.updatedAt - b.updatedAt)
			.map((row) => ({
				id: row.id,
				kind: 'birthday',
				label: row.label,
				date: row.date,
				recurs_yearly: row.recursYearly || null,
				remind: row.remind || null
			}))
	};
}

const archive = (cases: readonly MoveCase[]) => ({
	format: 'stella-archive',
	version: 1,
	household: 'H',
	people: cases.map(archived)
});

/** Restores `document`, handing back what the import warned of. */
async function restore(document: unknown, locale: Locale = 'en'): Promise<RestoreWarning[]> {
	const repo = createDrizzleRestoreRepository(db, sqlite, activityWording, sequentialIds());
	const plan = planRestore({ ids: sequentialIds(), clock }, document, {
		householdId: 'h1',
		actorId: 'u1',
		locale,
		...(await repo.readTarget('h1'))
	});
	await repo.applyRestore(plan, trail);
	return plan.warnings;
}

const profiles = () =>
	db
		.select({
			id: schema.contact.id,
			birthDate: schema.contact.birthDate,
			birthDatePrecision: schema.contact.birthDatePrecision,
			birthYearEstimate: schema.contact.birthYearEstimate,
			birthdayMuted: schema.contact.birthdayMuted
		})
		.from(schema.contact)
		.all()
		.sort((a, b) => a.id.localeCompare(b.id));
const dates = () =>
	db
		.select({
			id: schema.importantDate.id,
			contactId: schema.importantDate.contactId,
			kind: schema.importantDate.kind,
			label: schema.importantDate.label,
			date: schema.importantDate.date,
			recursYearly: schema.importantDate.recursYearly,
			remind: schema.importantDate.remind
		})
		.from(schema.importantDate)
		.all()
		.sort((a, b) => a.id.localeCompare(b.id));

/** What the rule, which the migration applies too, makes of every case. */
const byTheRule = (cases: readonly MoveCase[], locale: Locale = 'en') =>
	cases.map((c) => ({
		c,
		moved: moveBirthdayRows(
			{ ...c.profile, birthdayMuted: false },
			c.rows,
			otherBirthdayName(locale)
		)
	}));

describe('an older archive with birthday rows', () => {
	it('moves every case by the rule the migration applies', async () => {
		await restore(archive(MOVE_CASES));
		const expected = byTheRule(MOVE_CASES);
		expect(profiles()).toEqual(
			expected
				.map(({ c, moved: { profile } }) => ({
					id: c.id,
					...profile,
					birthdayMuted: profile.birthdayMuted ? 1 : 0
				}))
				.sort((a, b) => a.id.localeCompare(b.id))
		);
		expect(dates()).toEqual(
			expected
				.flatMap(({ c, moved }) =>
					moved.others.map((other) => ({
						id: other.id,
						contactId: c.id,
						kind: 'custom' as const,
						label: other.label,
						date: other.date,
						recursYearly: other.recursYearly ? 1 : 0,
						remind: 0
					}))
				)
				.sort((a, b) => a.id.localeCompare(b.id))
		);
		// Positive control: the table's cases do keep values beside the birthday.
		expect(dates().length).toBeGreaterThan(5);
	});

	it('says how many people kept another birthday', async () => {
		const warnings = await restore(archive(MOVE_CASES));
		const kept = byTheRule(MOVE_CASES).filter(({ moved }) => moved.others.length > 0).length;
		expect(warnings).toContainEqual({ code: 'otherBirthdaysKept', count: kept });
		expect(kept).toBeGreaterThan(1);
	});

	it('names a kept value in the importing member’s language', async () => {
		const otherDay = MOVE_CASES.filter(
			(c) => c.id === 'p-year-otherday' || c.id === 'p-year-otheryear'
		);
		await restore(archive(otherDay), 'de');
		expect(dates().map((one) => one.label)).toEqual([
			'Anderer Geburtstag',
			'Anderer Geburtstag: 1980'
		]);
	});

	it('writes nothing twice when the same archive is read again', async () => {
		await restore(archive(MOVE_CASES));
		const [people, kept] = [profiles(), dates()];
		const again = await restore(archive(MOVE_CASES));
		expect([profiles(), dates()]).toEqual([people, kept]);
		// The people are there already, so their birthday rows are not taken again; none says otherwise.
		expect(again.filter((w) => w.code === 'birthdayRowNotTaken')).toEqual([]);
		expect(again.filter((w) => w.code === 'otherBirthdaysKept')).toEqual([]);
	});

	it('names a birthday row it did not take, as the person is here already with another', async () => {
		const lea: MoveCase = {
			id: 'lea',
			profile: { birthDate: '1990-01-01', birthDatePrecision: 'full', birthYearEstimate: null },
			rows: []
		};
		await restore(archive([lea]));
		const withRow: MoveCase = {
			...lea,
			rows: [
				{
					id: 'd-lea',
					date: '1991-02-02',
					label: null,
					recursYearly: true,
					remind: true,
					updatedAt: 1
				}
			]
		};
		const warnings = await restore(archive([withRow]));
		expect(warnings).toContainEqual({ code: 'birthdayRowNotTaken', name: 'lea' });
		expect(profiles()).toEqual([
			{
				id: 'lea',
				birthDate: '1990-01-01',
				birthDatePrecision: 'full',
				birthYearEstimate: null,
				birthdayMuted: 0
			}
		]);
		expect(dates()).toEqual([]);
	});

	it.each([
		['its own text', [{ id: 'd-ida', date: '1984-03-12', label: 'Party at the lake' }]],
		[
			'a second row with another day',
			[
				{ id: 'd-ida-2', date: '1984-04-12', label: null },
				{ id: 'd-ida', date: '1984-03-12', label: null }
			]
		]
	] as const)(
		'names a birthday row with %s it did not take, the day here being the same',
		async (_, rows) => {
			const ida: MoveCase = {
				id: 'ida',
				profile: { birthDate: '1984-03-12', birthDatePrecision: 'full', birthYearEstimate: null },
				rows: []
			};
			await restore(archive([ida]));
			const withRows: MoveCase = {
				...ida,
				rows: rows.map((row, index) => ({
					...row,
					recursYearly: true,
					remind: true,
					updatedAt: index
				}))
			};
			const warnings = await restore(archive([withRows]));
			expect(warnings).toContainEqual({ code: 'birthdayRowNotTaken', name: 'ida' });
			// What is written stays: the profile as it was, no row added.
			expect(profiles()).toEqual([
				{
					id: 'ida',
					birthDate: '1984-03-12',
					birthDatePrecision: 'full',
					birthYearEstimate: null,
					birthdayMuted: 0
				}
			]);
			expect(dates()).toEqual([]);
		}
	);

	it('keeps the muted switch an archive writes beside a day, and drops one without a day', async () => {
		await restore({
			format: 'stella-archive',
			version: 1,
			household: 'H',
			people: [
				{
					id: 'mia',
					display_name: 'mia',
					birth_date: '--04-02',
					birth_date_precision: 'month_day',
					birthday_muted: true
				},
				{
					id: 'ben',
					display_name: 'ben',
					birth_date: '1990',
					birth_date_precision: 'year',
					birthday_muted: true
				}
			]
		});
		expect(profiles().map((one) => [one.id, one.birthdayMuted])).toEqual([
			['ben', 0],
			['mia', 1]
		]);
	});
});
