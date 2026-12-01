import type { GraphFilters } from './types';

// The Filter menu's kinds of line and which lines a set of switches keeps (docs/dev/05 §5.8).

/** Every kind the Filter menu offers, in the order it lists them. */
export const FILTER_KEYS = [
	'family',
	'romantic',
	'social',
	'professional',
	'circles',
	'kinship'
] as const;

export type FilterKey = (typeof FILTER_KEYS)[number];

// Circles show on the route but start off on a person's card, where they double the nodes for what the profile lists (docs/dev/05 §5.5).
export function openingFilterKeys(compact: boolean): ReadonlySet<string> {
	return new Set(FILTER_KEYS.filter((key) => !(compact && key === 'circles')));
}

/** What `applyFilters` keeps for the kinds in `active`, never dropping the centre. */
export function graphFiltersFor(
	active: ReadonlySet<string>,
	centerId: string | null,
	switches: { formerLinks: boolean } = { formerLinks: true }
): GraphFilters {
	const categories = (['family', 'romantic', 'social', 'professional'] as const).filter((c) =>
		active.has(c)
	);
	const edgeKinds: GraphFilters['edgeKinds'] = [];
	if (categories.length) edgeKinds.push('relationship');
	if (active.has('circles')) edgeKinds.push('membership');
	if (active.has('kinship')) edgeKinds.push('kinship');
	return {
		edgeKinds,
		categories,
		hideFormer: !switches.formerLinks,
		keepNodeId: centerId ?? undefined
	};
}
