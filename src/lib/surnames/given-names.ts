import type { Locale } from '../i18n/locales';
import { withNameParts, type StoredName } from '../people/display-name';

// Names given but unsent, read by every list through `withGivenNames` by the server's own rule, so nothing changes again on reload (docs/dev/02 §2.2.4.4).

interface GivenBatch {
	ids: readonly string[];
	lastName: string;
}

/** The batches given and not yet reloaded, by the key they are held under. */
export type Given = Readonly<Record<string, GivenBatch>>;

/** A batch was handed to the undo window: its people carry `lastName` from now on. */
export function give(given: Given, key: string, ids: readonly string[], lastName: string): Given {
	return { ...given, [key]: { ids, lastName } };
}

/** The batch was taken back, failed, or is in the reloaded data: the lists read the data again. */
export function release(given: Given, key: string): Given {
	if (!(key in given)) return given;
	const rest = { ...given };
	delete rest[key];
	return rest;
}

/** The last name each person was given, a later batch winning over an earlier one. */
export function namesGiven(given: Given): ReadonlyMap<string, string> {
	return new Map(
		Object.values(given).flatMap((batch) => batch.ids.map((id) => [id, batch.lastName] as const))
	);
}

/** The same list object comes back when nothing is given, as the shell tells reloaded from kept lists by identity. */
export function withGivenNames<T extends StoredName & { id: string }>(
	people: T[],
	names: ReadonlyMap<string, string>,
	locale: Locale
): T[] {
	if (names.size === 0) return people;
	return people.map((person) => {
		const lastName = names.get(person.id);
		return lastName === undefined
			? person
			: { ...person, ...withNameParts(person, { lastName }, locale) };
	});
}
