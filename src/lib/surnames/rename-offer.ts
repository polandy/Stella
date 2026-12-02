import { foldSurname } from '#lib/suggestions/rules/surnames.js';

// Offers a changed last name to family still carrying the old one, folded (docs/dev/02 §2.2.4.7).

/** A relative with a last name, and the names the household declined for them, folded. */
export interface NamedKin {
	id: string;
	name: string;
	lastName: string;
	declined: readonly string[];
}

export function renameOffer(
	family: readonly NamedKin[],
	from: string,
	to: string
): { id: string; name: string }[] {
	const [before, after] = [from.trim(), to.trim()];
	if (!before || !after || before === after) return [];
	const folded = foldSurname(before);
	return family
		.filter(
			(kin) =>
				foldSurname(kin.lastName) === folded &&
				kin.lastName.trim() !== after &&
				!kin.declined.includes(foldSurname(after))
		)
		.map(({ id, name }) => ({ id, name }));
}
