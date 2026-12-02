// The closed category list lives here because a component cannot import from `#lib/server`.

export const RELATIONSHIP_CATEGORIES = [
	'family',
	'romantic',
	'social',
	'professional',
	'other'
] as const;

/** One of `RELATIONSHIP_CATEGORIES`. */
export type RelationshipCategory = (typeof RELATIONSHIP_CATEGORIES)[number];
