import type { BirthDatePrecision } from './contacts';
import { clearsNoLastName } from '../../../surnames/review';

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

/** The survivor keeps what it says and blanks fill from the other; birth date and precision move together, deceased is an OR with its date; *no last name* fills only while neither record has a last name. */
export function mergeProfiles(
	keep: MergeableProfile,
	mergedAway: MergeableProfile
): MergeableProfile {
	const merged = { ...keep };
	for (const field of FILL_IF_EMPTY) {
		merged[field] ??= mergedAway[field];
	}

	if (keep.birthDate === null && mergedAway.birthDate !== null) {
		merged.birthDate = mergedAway.birthDate;
		merged.birthDatePrecision = mergedAway.birthDatePrecision;
	}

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
