import { matchesQuery, startsWithQuery, type DirectoryPerson } from './directory';

/** The person fields a search picker needs — the same shape the directory already filters on. */
export interface SelectablePerson extends DirectoryPerson {
	/** Only for pickers whose form reads it, e.g. dating a family link (docs/dev/02 §2.4). */
	birthDate?: string | null;
	/** The birth date on record, for pickers that offer a birthday or an age (docs/dev/02 §2.13.2). */
	recordedBirth?: string | null;
	/** The estimate beside a day without a year, which an age counts from (ADR-152). */
	birthYearEstimate?: string | null;
	/** Where and when they were met: with the description, what tells namesakes apart (docs/dev/02 §2.2.3). */
	metPlace?: string | null;
	metDate?: string | null;
	/** Required, so no picker's list forgets it and shows initials for someone with a photo. */
	avatarPhotoId: string | null;
}

/** People matching `query`, best name-match first. Empty query returns everyone, unsorted. */
export function filterPeople<T extends SelectablePerson>(query: string, people: T[]): T[] {
	const q = query.trim();
	if (q === '') return people;
	return people
		.filter((p) => matchesQuery(p, q))
		.sort((a, b) => Number(startsWithQuery(b, q)) - Number(startsWithQuery(a, q)));
}

/** The box is empty once a chip is held, so `required` would refuse a filled form. */
export function stillNeedsAPick(required: boolean, selectedCount: number): boolean {
	return required && selectedCount === 0;
}

/** Kept, a surname search stays for the rest of the family; the picked person leaves the list either way. */
export function queryAfterPick(query: string, keepSearch: boolean): string {
	return keepSearch ? query : '';
}
