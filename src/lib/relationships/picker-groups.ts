import type { Exclusion } from './exclusions';
import type { RelationshipTypeOption, SelectableType } from './type-options';

// The reason is said once above the refused run, never in the entry's label, where two "X of" phrases would read as one claim.

/** A run of picker entries sharing one answer: refused for this reason, or free to pick. */
export interface PickerGroup<T extends SelectableType> {
	/** Null for a run that can be picked. */
	exclusion: Exclusion | null;
	options: RelationshipTypeOption<T>[];
}

/** Whether two answers are the same one, down to the person and the link they name. */
function sameExclusion(a: Exclusion | null, b: Exclusion | null): boolean {
	if (a === null || b === null) return a === b;
	return (
		a.reason === b.reason &&
		a.personId === b.personId &&
		a.partnerId === b.partnerId &&
		a.tie?.typeKey === b.tie?.typeKey &&
		a.tie?.side === b.tie?.side &&
		a.tie?.label === b.tie?.label
	);
}

/** Consecutive runs sharing one answer; order and every entry kept. */
export function groupByExclusion<T extends SelectableType>(
	options: readonly RelationshipTypeOption<T>[],
	exclusionOf: (option: RelationshipTypeOption<T>) => Exclusion | null
): PickerGroup<T>[] {
	const groups: PickerGroup<T>[] = [];
	for (const option of options) {
		const exclusion = exclusionOf(option);
		const last = groups.at(-1);
		if (last && sameExclusion(last.exclusion, exclusion)) {
			last.options.push(option);
		} else {
			groups.push({ exclusion, options: [option] });
		}
	}
	return groups;
}

/** The entry an untouched select stands on: the first enabled one; null when all are refused. */
export function firstPickable<T extends SelectableType>(
	options: readonly RelationshipTypeOption<T>[],
	exclusionOf: (option: RelationshipTypeOption<T>) => Exclusion | null
): RelationshipTypeOption<T> | null {
	return options.find((option) => exclusionOf(option) === null) ?? null;
}
