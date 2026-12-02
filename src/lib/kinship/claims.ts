import {
	AUNT_UNCLE_TYPE_KEY,
	COUSIN_TYPE_KEY,
	GRANDPARENT_GRANDCHILD_TYPE_KEY,
	GREAT_GRANDPARENT_TYPE_KEY,
	HALF_SIBLING_TYPE_KEY,
	PARENT_CHILD_TYPE_KEY,
	PARENT_IN_LAW_TYPE_KEY,
	SIBLING_IN_LAW_TYPE_KEY,
	SIBLING_TYPE_KEY
} from '#lib/relationships/type-keys.js';
import type { KinTerm } from './kinship';

// Storing a worked-out relative (docs/dev/02 §2.4.1): a step term offers the direct link as a correction (no step type exists), every other term is confirmed as it stands; pure and language-free.

/** Which end of a directed link the subject of the page is. */
export type ClaimElder = 'subject' | 'relative' | null;

/** A link a worked-out term can be stored as. */
export interface DirectClaim {
	/** The relationship type to store. */
	typeKey: string;
	/** Who stands at the `from` end, or `null` for a symmetric type. */
	elder: ClaimElder;
}

const DIRECT_CLAIMS: Partial<Record<KinTerm, DirectClaim>> = {
	'step-child': { typeKey: PARENT_CHILD_TYPE_KEY, elder: 'subject' },
	'step-parent': { typeKey: PARENT_CHILD_TYPE_KEY, elder: 'relative' },
	'step-sibling': { typeKey: SIBLING_TYPE_KEY, elder: null }
};

const CONFIRMED_CLAIMS: Partial<Record<KinTerm, DirectClaim>> = {
	sibling: { typeKey: SIBLING_TYPE_KEY, elder: null },
	'half-sibling': { typeKey: HALF_SIBLING_TYPE_KEY, elder: null },
	grandparent: { typeKey: GRANDPARENT_GRANDCHILD_TYPE_KEY, elder: 'relative' },
	grandchild: { typeKey: GRANDPARENT_GRANDCHILD_TYPE_KEY, elder: 'subject' },
	'aunt-uncle': { typeKey: AUNT_UNCLE_TYPE_KEY, elder: 'relative' },
	'niece-nephew': { typeKey: AUNT_UNCLE_TYPE_KEY, elder: 'subject' },
	'great-grandparent': { typeKey: GREAT_GRANDPARENT_TYPE_KEY, elder: 'relative' },
	'great-grandchild': { typeKey: GREAT_GRANDPARENT_TYPE_KEY, elder: 'subject' },
	cousin: { typeKey: COUSIN_TYPE_KEY, elder: null },
	'parent-in-law': { typeKey: PARENT_IN_LAW_TYPE_KEY, elder: 'relative' },
	'child-in-law': { typeKey: PARENT_IN_LAW_TYPE_KEY, elder: 'subject' },
	'sibling-in-law': { typeKey: SIBLING_IN_LAW_TYPE_KEY, elder: null }
};

/** The direct link a step term could really be, or `null` for every other term. */
export function directClaimFor(term: KinTerm): DirectClaim | null {
	return DIRECT_CLAIMS[term] ?? null;
}

/** The link a confirmed term is stored as, or `null` for a step term, which is corrected instead. */
export function confirmedClaimFor(term: KinTerm): DirectClaim | null {
	return CONFIRMED_CLAIMS[term] ?? null;
}

/** The two ends of the row a confirmed claim writes, in the order it is stored. */
export interface ClaimEndpoints {
	/** The `from` end — the elder generation, where the type is directed. */
	fromId: string;
	/** The `to` end — the younger generation, where the type is directed. */
	toId: string;
}

/** The elder is `from`; a symmetric type is stored subject-first. */
export function claimEndpoints(
	claim: DirectClaim,
	subjectId: string,
	relativeId: string
): ClaimEndpoints {
	return claim.elder === 'relative'
		? { fromId: relativeId, toId: subjectId }
		: { fromId: subjectId, toId: relativeId };
}
