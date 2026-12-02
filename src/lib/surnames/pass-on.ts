import { foldSurname } from '#lib/suggestions/rules/surnames.js';

// Whom the toast offers a name to (docs/dev/02 §2.2.4.5): one generation at a time, only ever a blank.

/** A relative with no last name yet, and the names the household declined for them, folded. */
export interface NamelessKin {
	id: string;
	name: string;
	declined: readonly string[];
}

/** For each person the viewer may see: their children and siblings without a last name. */
export type PassOnMap = Readonly<Record<string, readonly NamelessKin[]>>;

export function passOnOffer(
	map: PassOnMap,
	freshIds: readonly string[],
	lastName: string,
	namedThisVisit: ReadonlySet<string>
): { id: string; name: string }[] {
	const batch = new Set(freshIds);
	const folded = foldSurname(lastName);
	const offered = new Map<string, string>();
	for (const id of freshIds) {
		for (const kin of map[id] ?? []) {
			if (batch.has(kin.id) || namedThisVisit.has(kin.id) || kin.declined.includes(folded))
				continue;
			offered.set(kin.id, kin.name);
		}
	}
	return [...offered].map(([id, name]) => ({ id, name }));
}
