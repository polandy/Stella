import type { StoredDatePrecision } from './stored-birth';
import { clearsNoLastName } from '../../../surnames/review';
import { isWholeDay } from '../../../dates/calendar';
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
	birthDatePrecision: StoredDatePrecision;
	/** A year worked out from an age, beside no date or a day without a year (docs/dev/03 §3.4). */
	birthYearEstimate: string | null;
	birthdayMuted: boolean;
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

type Birth = Pick<
	MergeableProfile,
	'birthDate' | 'birthDatePrecision' | 'birthYearEstimate' | 'birthdayMuted'
>;

/** The year a profile names, never an estimate. */
function recordedYear({ birthDate, birthDatePrecision }: BirthDate): string | undefined {
	return birthDatePrecision === 'full' || birthDatePrecision === 'year'
		? birthDate?.slice(0, 4)
		: undefined;
}

/** The whole date of a `--MM-DD` in a year; undefined where that year has no such day. */
function dayInYear(monthDay: string, year: string): BirthDate | undefined {
	const joined = `${year}${monthDay.slice(1)}`;
	return isWholeDay(joined) ? { birthDate: joined, birthDatePrecision: 'full' } : undefined;
}

const namesDay = (birth: BirthDate) =>
	birth.birthDate !== null && namesADay(birth.birthDatePrecision);

/** A date naming a day beats one that does not, the survivor's first; a recorded year joins a year-less day. */
function mergeBirthDates(keep: BirthDate, mergedAway: BirthDate): BirthDate {
	const { birthDate, birthDatePrecision } = keep;
	const own = { birthDate, birthDatePrecision };
	const other = mergedAway.birthDate;
	if (birthDate !== null && birthDatePrecision === 'month_day') {
		const year = recordedYear(mergedAway);
		return (year && dayInYear(birthDate, year)) || own;
	}
	const replaces =
		other !== null && (birthDate === null || (!namesDay(keep) && namesDay(mergedAway)));
	if (!replaces) return own;

	const joined =
		birthDate !== null &&
		birthDatePrecision === 'year' &&
		mergedAway.birthDatePrecision === 'month_day'
			? dayInYear(other, birthDate)
			: undefined;
	return joined ?? { birthDate: other, birthDatePrecision: mergedAway.birthDatePrecision };
}

/** Profile against profile (ADR-152): the day as above, an estimate only where no year is known, muted when a side with a day was. */
export function mergeBirths(keep: Birth, mergedAway: Birth): Birth {
	const date = mergeBirthDates(keep, mergedAway);
	const yearKnown = date.birthDate !== null && date.birthDatePrecision !== 'month_day';
	const muted = (side: Birth) => namesDay(side) && side.birthdayMuted;
	return {
		...date,
		// A year 29 February cannot join stays as an estimate, as in the move (docs/dev/02 §2.13.2).
		birthYearEstimate: yearKnown
			? null
			: (keep.birthYearEstimate ??
				mergedAway.birthYearEstimate ??
				(date.birthDate === null
					? null
					: (recordedYear(keep) ?? recordedYear(mergedAway) ?? null))),
		birthdayMuted: namesDay(date) && (muted(keep) || muted(mergedAway))
	};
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

	Object.assign(merged, mergeBirths(keep, mergedAway));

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
