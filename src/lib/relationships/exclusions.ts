import type { RelationshipCategory } from './categories';
import { BIOLOGICAL_PARENT_KIND, maxParentsOf, type ParentKind } from './parent-kinds';
import { PARENT_CHILD_TYPE_KEY, PARTNER_TYPE_KEYS } from './type-keys';
import type { RelationshipSide } from './type-options';

// Ties that cannot stand beside those on record (docs/dev/02 §2.4); the picker and the write both read this, so they never disagree; facts are scoped to the viewer, so a refusal never names someone unseen, and exclude `former` and widowed links.

/** Why a type may not be claimed between two people. */
export type ExclusionReason = 'alreadyRomantic' | 'romanticTaken' | 'parentsComplete';

/** Per child for biological and adoptive parents, counted apart; foster and step parents have no limit. */
export const MAX_PARENTS = 2;

/** The type picker's question, before a kind is chosen: is the parent type open in any kind? */
export const ANY_PARENT_KIND = 'any';

/** Only romance is held once per pair; everything else stacks, since a godparent is often a grandparent too. */
const EXCLUSIVE_CATEGORIES: readonly RelationshipCategory[] = ['romantic'];

/** How the link in the way reads, so a refusal names it: own types as typed, built-ins by key, `side` picks the label. */
export interface TieReference {
	typeKey: string;
	side: RelationshipSide;
	/** The stored label, and the fallback for a type Stella does not own. */
	label: string;
}

/** One link the subject already carries, in the fields the rules read. */
export interface SubjectTie extends TieReference {
	/** The row, so a link being retyped can be left out of the answer. */
	relationshipId: string;
	otherContactId: string;
	category: RelationshipCategory;
}

/** An undirected pair of ids. */
export interface ExclusionPair {
	a: string;
	b: string;
}

/** A parent → child link as the kinship graph holds it. */
export interface ExclusionParentEdge {
	parentId: string;
	childId: string;
	/** Absent reads as biological, what every parent link was before kinds. */
	kind?: ParentKind;
}

/** A partnership that still holds, with the day it began where entered. */
export interface RomanticPair extends ExclusionPair {
	/** Not read by these rules; the form's second-parent offer (rule L3) tells a step-parent by it. */
	sinceDate?: string | null;
	/** Set on a widowed pair only: the day the death ended it, where known. */
	endDay?: string | null;
}

/** What is on record, as the rules need it. Everything is scoped to one viewer already. */
export interface ExclusionFacts {
	/** The subject's birth date as the kinship read has it; rule L3 in the add form reads it. */
	subjectBirthDate?: string | null;
	/** Every link the subject carries, from their perspective. */
	subjectTies: readonly SubjectTie[];
	/** Partner and spouse links across the household — **only those that still hold**. */
	romanticPairs: readonly RomanticPair[];
	/** Partnerships a death ended: they refuse nothing; the second-parent offer still reads them. */
	widowedPairs: readonly RomanticPair[];
	/** Everybody recorded as dead: a partnership with one of them never holds. */
	deceasedIds: readonly string[];
	/** Parent → child links across the household. */
	parentEdges: readonly ExclusionParentEdge[];
}

/** The claim being weighed: this type, read this way round, between these two. */
export interface ExclusionQuery {
	/** Whose profile the claim is made from; `side` is read from their perspective. */
	subjectId: string;
	targetId: string;
	type: { key: string; category: RelationshipCategory };
	side: RelationshipSide;
	/** A link being retyped is not measured against itself. */
	exceptId?: string | null;
	/** The claim is a past tie: the one-partner rule is about partnerships that hold. */
	former?: boolean;
	/** The kind of a parent claim; absent reads as biological. */
	parentKind?: ParentKind | typeof ANY_PARENT_KIND;
}

/** Why the claim is refused, and what makes that reason concrete. */
export interface Exclusion {
	reason: ExclusionReason;
	/** Whoever the reason is about, never a bystander. */
	personId: string;
	/** Who that person is already with, for `romanticTaken`. */
	partnerId?: string;
	/** Which kind of parent is complete, for `parentsComplete`. */
	parentKind?: ParentKind;
	/** The link in the way, so the reason names it. */
	tie?: TieReference;
}

const joins = (pair: ExclusionPair, x: string, y: string) =>
	(pair.a === x && pair.b === y) || (pair.a === y && pair.b === x);

/** Whoever this person's romantic tie is with, ignoring the one being asked about. */
function romanticPartnerOf(
	facts: ExclusionFacts,
	personId: string,
	besides: string
): string | null {
	for (const pair of facts.romanticPairs) {
		if (pair.a === personId && pair.b !== besides) return pair.b;
		if (pair.b === personId && pair.a !== besides) return pair.a;
	}
	return null;
}

/** The pair's own child end, for a parent link read from `side`. */
const childOf = (query: ExclusionQuery) =>
	query.side === 'reverse' ? query.subjectId : query.targetId;

/** Why this type may not be stored, or null; this pair's problems first, as fixing that link is the way out. */
export function exclusionFor(facts: ExclusionFacts, query: ExclusionQuery): Exclusion | null {
	const { subjectId, targetId, type, exceptId, former } = query;

	if (EXCLUSIVE_CATEGORIES.includes(type.category)) {
		const band = facts.subjectTies.find(
			(tie) =>
				tie.otherContactId === targetId &&
				tie.relationshipId !== exceptId &&
				EXCLUSIVE_CATEGORIES.includes(tie.category)
		);
		if (band) {
			return {
				reason: 'alreadyRomantic',
				personId: targetId,
				tie: { typeKey: band.typeKey, side: band.side, label: band.label }
			};
		}
	}

	const withTheDead = facts.deceasedIds.includes(subjectId) || facts.deceasedIds.includes(targetId);
	if (PARTNER_TYPE_KEYS.includes(type.key) && !former && !withTheDead) {
		// Which of the two is spoken for is the point of the sentence, so it is carried rather
		// than left for the reader to guess from whose page they happen to be on.
		const subjectPartner = romanticPartnerOf(facts, subjectId, targetId);
		if (subjectPartner) {
			return { reason: 'romanticTaken', personId: subjectId, partnerId: subjectPartner };
		}
		const targetPartner = romanticPartnerOf(facts, targetId, subjectId);
		if (targetPartner) {
			return { reason: 'romanticTaken', personId: targetId, partnerId: targetPartner };
		}
	}

	const parentKind = query.parentKind ?? BIOLOGICAL_PARENT_KIND;
	const max = parentKind === ANY_PARENT_KIND ? null : maxParentsOf(parentKind);
	if (type.key === PARENT_CHILD_TYPE_KEY && parentKind !== ANY_PARENT_KIND && max !== null) {
		const child = childOf(query);
		// The pair being asked about is left out: flipping or re-stating this very link must
		// not read as one more parent arriving.
		const parents = facts.parentEdges.filter(
			(edge) =>
				edge.childId === child &&
				(edge.kind ?? BIOLOGICAL_PARENT_KIND) === parentKind &&
				!joins({ a: edge.parentId, b: edge.childId }, subjectId, targetId)
		);
		if (parents.length >= max) return { reason: 'parentsComplete', personId: child, parentKind };
	}

	return null;
}
