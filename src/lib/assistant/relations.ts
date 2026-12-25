import * as v from 'valibot';
import type { KinTerm, KinVariant } from '../kinship/kinship';
import { RELATIONSHIP_CATEGORIES, type RelationshipCategory } from '../relationships/categories';
import { PARENT_KINDS, type ParentKind } from '../relationships/parent-kinds';
import { otherEndRole } from '../relationships/roles';
import { CURRENT_RELATIONSHIP_STATUS } from '../relationships/status';
import { GODPARENT_TYPE_KEY, PARTNER_TYPE_KEYS } from '../relationships/type-keys';
import { encodeRelationshipChoice, type RelationshipSide } from '../relationships/type-options';
import type { Relation } from './reading';

// What the model's word for a link means in Stella, and which link on record a change is about (docs/dev/02 §2.28.12).

/** A built-in type as a word names it: `side` is the side of whoever is that to the other. */
export interface TypeSide {
	typeKey: string;
	side: RelationshipSide;
	symmetric: boolean;
	category: RelationshipCategory;
}

const both = (typeKey: string, category: RelationshipCategory): TypeSide => ({
	typeKey,
	side: 'forward',
	symmetric: true,
	category
});
const family = (typeKey: string, side: RelationshipSide): TypeSide => ({
	typeKey,
	side,
	symmetric: false,
	category: 'family'
});

export const RELATION_TYPES: Readonly<Record<Relation, TypeSide>> = {
	parent: family('parent_child', 'forward'),
	child: family('parent_child', 'reverse'),
	sibling: both('sibling', 'family'),
	half_sibling: both('half_sibling', 'family'),
	partner: both('partner', 'romantic'),
	spouse: both('spouse', 'romantic'),
	grandparent: family('grandparent_grandchild', 'forward'),
	grandchild: family('grandparent_grandchild', 'reverse'),
	aunt_uncle: family('aunt_uncle_niece_nephew', 'forward'),
	niece_nephew: family('aunt_uncle_niece_nephew', 'reverse'),
	cousin: both('cousin', 'family'),
	godparent: family(GODPARENT_TYPE_KEY, 'forward'),
	godchild: family(GODPARENT_TYPE_KEY, 'reverse'),
	parent_in_law: family('parent_in_law_child_in_law', 'forward'),
	child_in_law: family('parent_in_law_child_in_law', 'reverse'),
	sibling_in_law: both('sibling_in_law', 'family'),
	friend: both('friend', 'social'),
	neighbour: both('neighbor', 'social'),
	colleague: both('colleague', 'professional'),
	knows: both('knows', 'social')
};

const INVERSE: Partial<Record<Relation, Relation>> = {
	parent: 'child',
	child: 'parent',
	grandparent: 'grandchild',
	grandchild: 'grandparent',
	aunt_uncle: 'niece_nephew',
	niece_nephew: 'aunt_uncle',
	godparent: 'godchild',
	godchild: 'godparent',
	parent_in_law: 'child_in_law',
	child_in_law: 'parent_in_law'
};
/** The same link told from the other end. */
export const inverseOf = (relation: Relation): Relation => INVERSE[relation] ?? relation;

/** One end of a link: what the other person is there, and what this one is to them. */
export interface LinkEnd {
	typeKey: string;
	side: RelationshipSide;
	/** The type's label on this side and on the other, for a type the household made. */
	label: string;
	otherLabel: string;
	parentKind: ParentKind | null;
	status: string;
	untilDate: string | null;
}

/** A link on record as `a` sees it. */
export interface RecordedLink extends LinkEnd {
	id: string;
	typeId: string;
	category: RelationshipCategory;
	description: string | null;
	sinceDate: string | null;
}
export interface RecordedTie extends RecordedLink {
	a: string;
	b: string;
}

const flippedSide = (side: RelationshipSide): RelationshipSide =>
	side === 'forward' ? 'reverse' : 'forward';
/** The same link read from its other end. */
export const seenFromOther = <T extends LinkEnd>(link: T): T => ({
	...link,
	side: flippedSide(link.side),
	label: link.otherLabel,
	otherLabel: link.label
});

/** The links between two people, each as the first of them sees it. */
export const linksBetween = (ties: readonly RecordedTie[], a: string, b: string): RecordedLink[] =>
	ties.flatMap((tie) =>
		tie.a === a && tie.b === b ? [tie] : tie.a === b && tie.b === a ? [seenFromOther(tie)] : []
	);

const nullableText = v.nullable(v.string());
export const LinkEndSchema = v.object({
	typeKey: v.string(),
	side: v.picklist(['forward', 'reverse']),
	label: v.string(),
	otherLabel: v.string(),
	parentKind: v.nullable(v.picklist(PARENT_KINDS)),
	status: v.string(),
	untilDate: nullableText
});
const LinkValue = v.object({
	typeId: v.string(),
	...LinkEndSchema.entries,
	category: v.picklist(RELATIONSHIP_CATEGORIES),
	description: nullableText,
	sinceDate: nullableText
});

/** A link as text without its id, to tell whether anything of it changed since it was shown. */
export const linkValue = (link: Omit<RecordedLink, 'id'>): string =>
	JSON.stringify(v.parse(LinkValue, link));

/** `link` with what `linkValue` told of it. */
export const linkFrom = <T extends { id: string }>(link: T, value: string) => ({
	...link,
	...v.parse(LinkValue, JSON.parse(value))
});

export const isCurrent = (link: Pick<LinkEnd, 'status'>) =>
	link.status === CURRENT_RELATIONSHIP_STATUS;

const isType = (link: LinkEnd, { typeKey, side, symmetric }: TypeSide): boolean =>
	link.typeKey === typeKey && (symmetric || link.side === side);
/** Whether the link is this one word for word; a mother is no mother-in-law, a partner no spouse. */
export const isRelation = (link: LinkEnd, relation: Relation): boolean =>
	isType(link, RELATION_TYPES[relation]);

/** Couples are named loosely: an ended *marriage* may be on record as a partnership. */
const mayMean = (link: RecordedLink, relation: Relation): boolean =>
	isRelation(link, relation) ||
	(RELATION_TYPES[relation].category === 'romantic' && PARTNER_TYPE_KEYS.includes(link.typeKey));

/** What a link said does: to one of the links there, or a new one beside them. */
export interface LinkPlan {
	/** Already so; `changes` then holds the link the text says it is not, where that is there as well. */
	onRecord: boolean;
	/** The links that may become it. */
	changes: RecordedLink[];
	/** Whether it may stand as a further one. */
	beside: boolean;
	/** The id of the link that changes, `NEW_LINK`, or null while the member has to say. */
	choice: string | null;
}
export const NEW_LINK = 'new';

/** Family words and couples change a link of their kind; everything else is added beside what is there. */
export function planLink(
	relation: Relation,
	instead: Relation | null,
	links: readonly RecordedLink[],
	holds: (link: RecordedLink) => boolean = isCurrent
): LinkPlan {
	const wanted = RELATION_TYPES[relation];
	const same = links.find((link) => isType(link, wanted));
	const corrected = instead ? links.find((link) => mayMean(link, instead)) : undefined;
	if (same && holds(same)) {
		const wrong = corrected && corrected.id !== same.id ? [corrected] : [];
		return { onRecord: true, changes: wrong, beside: false, choice: null };
	}
	if (corrected) {
		const beside = !same && wanted.category !== 'romantic';
		return { onRecord: false, changes: [corrected], beside, choice: corrected.id };
	}
	// A link that ended holds again.
	if (same) return { onRecord: false, changes: [same], beside: false, choice: same.id };
	const alike = links.filter(
		(link) => link.category === wanted.category && (isCurrent(link) || link.category === 'romantic')
	);
	if (wanted.category === 'romantic')
		return {
			onRecord: false,
			changes: alike,
			beside: alike.length === 0,
			choice: alike[0]?.id ?? NEW_LINK
		};
	const changes = wanted.category === 'family' ? alike : [];
	const [only, ...more] = changes;
	const choice = more.length > 0 ? null : (only?.id ?? NEW_LINK);
	return { onRecord: false, changes, beside: true, choice };
}

/** The links a text ends: the one named, else a couple's, else a friendship or work, never the family. */
export function endingLinks(
	relation: Relation | null,
	links: readonly RecordedLink[]
): RecordedLink[] {
	const current = links.filter(isCurrent);
	if (relation) return current.filter((link) => mayMean(link, relation));
	const couple = current.filter((link) => link.category === 'romantic');
	if (couple.length > 0) return couple;
	return current.filter((link) => link.category === 'social' || link.category === 'professional');
}

/** The links a text may take off: exactly the one named, or any while it names none. */
export const removableLinks = (
	relation: Relation | null,
	links: readonly RecordedLink[]
): RecordedLink[] => links.filter((link) => relation === null || isRelation(link, relation));

/** The end `person` has in a link of this kind, before it is on record. */
export const endOf = (relation: Relation): LinkEnd => ({
	typeKey: RELATION_TYPES[relation].typeKey,
	side: RELATION_TYPES[relation].side,
	label: '',
	otherLabel: '',
	parentKind: null,
	status: CURRENT_RELATIONSHIP_STATUS,
	untilDate: null
});

/** The type and side as the commands take them; a built-in type's id is its key. */
export const choiceOf = (relation: Relation): string =>
	encodeRelationshipChoice(RELATION_TYPES[relation].typeKey, RELATION_TYPES[relation].side);

/** What Stella works out between two people nobody linked: what the other is, and through whom. */
export interface WorkedOut {
	term: KinTerm;
	variant: KinVariant;
	via: string[];
}

/** Whether a link said says something else than Stella works out; godparents are often relatives too. */
export function contradicts(relation: Relation, workedOut: WorkedOut | null): boolean {
	const { category, typeKey } = RELATION_TYPES[relation];
	if (!workedOut || category !== 'family' || typeKey === GODPARENT_TYPE_KEY) return false;
	return otherEndRole(RELATION_TYPES[relation]) !== workedOut.term;
}
/** Whether Stella already works out what is said. */
export const worksOut = (relation: Relation, workedOut: WorkedOut | null): boolean =>
	workedOut !== null && otherEndRole(RELATION_TYPES[relation]) === workedOut.term;
