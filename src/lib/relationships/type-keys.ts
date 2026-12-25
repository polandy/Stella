import type { Relation } from '../suggestions/types';

// Seeded type keys reasoned about by name; a seeded type's row id is its key, so one constant serves `key` and `typeId`.

/** Parent → child, the direction the row is stored in. */
export const PARENT_CHILD_TYPE_KEY = 'parent_child';

/** Grandparent → grandchild, the direction the row is stored in. */
export const GRANDPARENT_GRANDCHILD_TYPE_KEY = 'grandparent_grandchild';

/** Sibling: undirected, stored one way round. */
export const SIBLING_TYPE_KEY = 'sibling';

// Worked-out terms as stored types; never read back as primary links, so kept out of `RESERVED_TYPE_KEYS`.

/** Great-grandparent → great-grandchild, the direction the row is stored in. */
export const GREAT_GRANDPARENT_TYPE_KEY = 'great_grandparent_great_grandchild';

/** Half-sibling: undirected. Kept apart from `sibling`, which says the two are full siblings. */
export const HALF_SIBLING_TYPE_KEY = 'half_sibling';

/** Aunt or uncle → niece or nephew, the direction the row is stored in. */
export const AUNT_UNCLE_TYPE_KEY = 'aunt_uncle_niece_nephew';

/** Godparent → godchild, the direction the row is stored in; no kinship is worked out from it. */
export const GODPARENT_TYPE_KEY = 'godparent_godchild';

/** Cousin: undirected. */
export const COUSIN_TYPE_KEY = 'cousin';

/** Parent-in-law → child-in-law, the direction the row is stored in. */
export const PARENT_IN_LAW_TYPE_KEY = 'parent_in_law_child_in_law';

/** Sibling-in-law: undirected. */
export const SIBLING_IN_LAW_TYPE_KEY = 'sibling_in_law';

/** The one place a relation meets a type, so a rule cannot write the wrong link. */
export const TYPE_KEY_FOR_RELATION: Readonly<Record<Relation, string>> = {
	parent: PARENT_CHILD_TYPE_KEY,
	sibling: SIBLING_TYPE_KEY,
	'half-sibling': HALF_SIBLING_TYPE_KEY,
	grandparent: GRANDPARENT_GRANDCHILD_TYPE_KEY,
	'great-grandparent': GREAT_GRANDPARENT_TYPE_KEY,
	'aunt-uncle': AUNT_UNCLE_TYPE_KEY,
	cousin: COUSIN_TYPE_KEY,
	'parent-in-law': PARENT_IN_LAW_TYPE_KEY,
	'sibling-in-law': SIBLING_IN_LAW_TYPE_KEY
};

/** The relation a stored type answers, where it answers one — the other way round. */
export const RELATION_FOR_TYPE_KEY: Readonly<Partial<Record<string, Relation>>> =
	Object.fromEntries(
		Object.entries(TYPE_KEY_FOR_RELATION).map(([relation, typeKey]) => [typeKey, relation])
	) as Partial<Record<string, Relation>>;

/** Either of these makes someone a partner for kinship purposes. */
export const PARTNER_TYPE_KEYS: readonly string[] = ['partner', 'spouse'];

/** Types where the flipped pair cannot be true; a household's own directed type is left out on purpose. */
export const GENERATION_TYPE_KEYS: readonly string[] = [
	PARENT_CHILD_TYPE_KEY,
	GRANDPARENT_GRANDCHILD_TYPE_KEY,
	GREAT_GRANDPARENT_TYPE_KEY,
	AUNT_UNCLE_TYPE_KEY,
	GODPARENT_TYPE_KEY,
	PARENT_IN_LAW_TYPE_KEY
];
