import type { BirthDatePrecision } from './contacts';
import { clearsNoLastName } from '../../../surnames/review';
import { dayParts, isWholeDay } from '../../../dates/calendar';
import { namesADay } from '../../../dates/partial-date';

// The merged profile only; `display_name` and `visibility` are absent, as the survivor's own answer was chosen.

/** The nullable profile columns of a contact (docs/dev/03 §contact). */
export interface MergeableProfile {
	firstName: string | null;
	lastName: string | null;
	nickname: string | null;
	prefix: string | null;
	suffix: string | null;
	formerName: string | null;
	gender: string | null;
	pronouns: string | null;
	description: string | null;
	avatarPhotoId: string | null;
	birthDate: string | null;
	birthDatePrecision: BirthDatePrecision;
	isDeceased: boolean;
	deathDate: string | null;
	jobTitle: string | null;
	company: string | null;
	howWeMet: string | null;
	metDate: string | null;
	metPlace: string | null;
	/** When the household said they have no last name (docs/dev/02 §2.2.4.2). */
	withoutLastNameAt: number | null;
}

/** Columns where "the one that says something" wins, and the survivor says it first. */
const FILL_IF_EMPTY = [
	'firstName',
	'lastName',
	'nickname',
	'prefix',
	'suffix',
	'formerName',
	'gender',
	'pronouns',
	'description',
	'avatarPhotoId',
	'jobTitle',
	'company',
	'howWeMet',
	'metDate',
	'metPlace'
] as const satisfies readonly (keyof MergeableProfile)[];

export type BirthDate = Pick<MergeableProfile, 'birthDate' | 'birthDatePrecision'>;

/** A date naming a day beats one that does not; a recorded year, never an estimated age, joins a year-less day. */
function mergeBirthDates(keep: BirthDate, mergedAway: BirthDate): BirthDate {
	const { birthDate, birthDatePrecision } = keep;
	const other = mergedAway.birthDate;
	const replaces =
		other !== null &&
		(birthDate === null ||
			(!namesADay(birthDatePrecision) && namesADay(mergedAway.birthDatePrecision)));
	if (!replaces) return { birthDate, birthDatePrecision };

	if (
		birthDate !== null &&
		birthDatePrecision === 'year' &&
		mergedAway.birthDatePrecision === 'month_day'
	) {
		const joined = `${birthDate}${other.slice(1)}`;
		if (isWholeDay(joined)) return { birthDate: joined, birthDatePrecision: 'full' };
	}
	return { birthDate: other, birthDatePrecision: mergedAway.birthDatePrecision };
}

/** A record's birth date beside the dates of its birthday rows. */
export interface Born {
	record: BirthDate;
	rowDates: readonly string[];
}

const yearIn = (date: string): number | null => dayParts(date)?.year ?? null;

/** The record of a survivor whose birthday is a row: their own, plus the other's birth year as a bare year (no second birthday) where theirs has none. */
export function birthDateBesideRow(keep: Born, mergedAway: Born): BirthDate {
	const own = keep.record;
	// A blank record carries precision `full` too.
	const settled =
		(own.birthDate !== null && own.birthDatePrecision !== 'age') ||
		keep.rowDates.some((date) => yearIn(date) !== null);
	if (settled) return own;

	const { birthDate, birthDatePrecision } = mergedAway.record;
	const rowYear = mergedAway.rowDates.map(yearIn).find((year) => year !== null);
	const recorded =
		rowYear?.toString() ??
		(birthDatePrecision === 'full' || birthDatePrecision === 'year'
			? birthDate?.slice(0, 4)
			: undefined);
	if (recorded) return { birthDate: recorded, birthDatePrecision: 'year' };
	return own.birthDate === null && birthDatePrecision === 'age' ? mergedAway.record : own;
}

/** The record of a survivor taking the other's birthday rows: no estimate stays beside one that names a year; undefined when nothing changes. */
export function birthDateUnderMovedRow(keep: Born, mergedAway: Born): BirthDate | undefined {
	const other = mergedAway.record;
	const estimateStays =
		keep.record.birthDatePrecision !== 'age' ||
		(other.birthDate !== null && namesADay(other.birthDatePrecision)) ||
		!mergedAway.rowDates.some((date) => yearIn(date) !== null);
	if (estimateStays) return undefined;
	return other.birthDatePrecision === 'year'
		? other
		: { birthDate: null, birthDatePrecision: 'full' };
}

/** The survivor keeps what it says (bar a birth date naming no day) and blanks fill from the other; birth date and precision move together, deceased is an OR with its date; *no last name* fills only while neither record has a last name. */
export function mergeProfiles(
	keep: MergeableProfile,
	mergedAway: MergeableProfile
): MergeableProfile {
	const merged = { ...keep };
	for (const field of FILL_IF_EMPTY) {
		merged[field] ??= mergedAway[field];
	}

	Object.assign(merged, mergeBirthDates(keep, mergedAway));

	if (mergedAway.isDeceased && !keep.isDeceased) {
		merged.isDeceased = true;
		merged.deathDate = mergedAway.deathDate;
	} else {
		merged.deathDate ??= mergedAway.deathDate;
	}

	merged.withoutLastNameAt = clearsNoLastName(merged.lastName)
		? null
		: (keep.withoutLastNameAt ?? mergedAway.withoutLastNameAt);

	return merged;
}
