import {
	moveBirthdayRows,
	type OtherBirthdayName,
	type ProfileBirthday
} from '../dates/birthday-move';
import type { RestoreContext } from './restore-context';
import { str, type Row } from './restore-fields';

// An older archive's birthday rows go into the profile by the migration's own rule (docs/dev/02 §2.15, ADR-152).

/** A person already here, as their profile's birthday stands, with the ids of their dates. */
export type KnownBirthdays = ReadonlyMap<
	string,
	Omit<ProfileBirthday, 'birthdayMuted'> & { dateIds: readonly string[] }
>;

const PRECISIONS = ['full', 'month_day', 'year'] as const;
const precisionOf = (contact: Row): ProfileBirthday['birthDatePrecision'] =>
	PRECISIONS.find((one) => one === contact.birth_date_precision) ?? 'full';

const asProfile = (contact: Row): ProfileBirthday => ({
	birthDate: str(contact, 'birth_date'),
	birthDatePrecision: precisionOf(contact),
	birthYearEstimate: str(contact, 'birth_year_estimate'),
	birthdayMuted: contact.birthday_muted === 1
});

const sameBirthday = (
	a: Omit<ProfileBirthday, 'birthdayMuted'>,
	b: Omit<ProfileBirthday, 'birthdayMuted'>
) => a.birthDate === b.birthDate && a.birthDatePrecision === b.birthDatePrecision;

/** Moves the birthday rows planned for each new person into their planned profile, in place; a person already here keeps their own, and a row that would have said otherwise or kept a date they lack is named. */
export function moveRestoredBirthdays(
	contacts: Row[],
	importantDates: Row[],
	known: KnownBirthdays,
	name: OtherBirthdayName,
	ctx: Pick<RestoreContext, 'warn'>
): Row[] {
	const rowsOf = Map.groupBy(
		importantDates.filter((row) => row.kind === 'birthday'),
		(row) => str(row, 'contact_id') ?? ''
	);
	const kept = importantDates.filter((row) => row.kind !== 'birthday');
	let peopleWithOthers = 0;
	for (const contact of contacts) {
		const id = str(contact, 'id') ?? '';
		const rows = rowsOf.get(id);
		if (!rows) continue;
		const moved = moveBirthdayRows(
			asProfile(contact),
			// An archive carries no time of change: a row later in it counts as changed later.
			rows.map((row, index) => ({
				id: str(row, 'id') ?? '',
				date: str(row, 'date') ?? '',
				label: str(row, 'label'),
				recursYearly: row.recurs_yearly === 1,
				remind: row.remind === 1,
				updatedAt: index
			})),
			name
		);
		const here = known.get(id);
		if (here) {
			const dropped = moved.others.some((other) => !here.dateIds.includes(other.id));
			if (dropped || !sameBirthday(here, moved.profile)) {
				ctx.warn({ code: 'birthdayRowNotTaken', name: str(contact, 'display_name') ?? '' });
			}
			continue;
		}
		const { profile } = moved;
		Object.assign(contact, {
			birth_date: profile.birthDate,
			birth_date_precision: profile.birthDatePrecision,
			birth_year_estimate: profile.birthYearEstimate,
			birthday_muted: profile.birthdayMuted ? 1 : 0
		});
		if (moved.others.length > 0) peopleWithOthers++;
		const stamp = rows[0] ?? {};
		for (const other of moved.others) {
			const source = rows.find((row) => row.id === other.id) ?? stamp;
			kept.push({
				id: other.id,
				contact_id: id,
				kind: 'custom',
				label: other.label,
				date: other.date,
				recurs_yearly: other.recursYearly ? 1 : 0,
				remind: 0,
				created_at: source.created_at,
				updated_at: source.updated_at
			});
		}
	}
	if (peopleWithOthers > 0) ctx.warn({ code: 'otherBirthdaysKept', count: peopleWithOthers });
	return kept;
}
