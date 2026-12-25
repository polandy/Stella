import { fallsAfter } from '#lib/dates/partial-date.js';
import type { KinPerson, ParentEdge, PartnerEdge } from '#lib/kinship/kinship.js';
import { MAX_PARENTS } from '#lib/relationships/exclusions.js';
import { parentThroughSibling, partnerOfParent } from '../reasons';
import type { LinkSuggestion, PrimaryLink, Rule, RuleId, Trigger } from '../types';
import type { SuggestionView } from '../view';

// The link rules (docs/dev/02 §2.4.1): offered, never silently written; they only say what follows, the engine filters; only parent links, as step ties are named, not stored.

/** The links a trigger puts in front of the rules: the one stored, those around a subject and their siblings, or every link for a household pass. */
function linksInScope(trigger: Trigger, view: SuggestionView): readonly PrimaryLink[] {
	switch (trigger.kind) {
		case 'link-stored':
			return [trigger.link];
		case 'person-reviewed':
			return view.primaryLinksAround(trigger.subjectId);
		case 'household-reviewed':
			return view.allPrimaryLinks();
	}
}

/** L1 and L2 are `certain`; L3 only `likely`, as a partner may be a step-parent. */
function parentLink(
	ruleId: Exclude<RuleId, 'K1'>,
	parentId: string,
	childId: string,
	reason: LinkSuggestion['reason']
): LinkSuggestion {
	return {
		kind: 'link',
		ruleId,
		confidence: ruleId === 'L3' ? 'likely' : 'certain',
		relation: 'parent',
		fromId: parentId,
		toId: childId,
		reason,
		// Never a rule's to answer: the engine drops or marks a declined claim (§6.4).
		dismissed: null
	};
}

/** L1 — a parent stored for one child is a parent of that child's siblings. */
export const L1: Rule = (trigger: Trigger, view: SuggestionView): LinkSuggestion[] => {
	const who = (id: string) => ({ id, name: view.nameOf(id) });
	return linksInScope(trigger, view)
		.filter((link) => link.kind === 'parent')
		.flatMap(({ fromId: parentId, toId: childId }) =>
			[...view.siblingsOf(childId)].map((sibling) =>
				parentLink(
					'L1',
					parentId,
					sibling,
					parentThroughSibling(who(parentId), who(childId), who(sibling))
				)
			)
		);
};

/** L2 — a stored sibling link means each side's known parents are the other's parents. */
export const L2: Rule = (trigger: Trigger, view: SuggestionView): LinkSuggestion[] => {
	const who = (id: string) => ({ id, name: view.nameOf(id) });
	const found: LinkSuggestion[] = [];
	for (const link of linksInScope(trigger, view)) {
		if (link.kind !== 'sibling') continue;
		for (const [one, other] of [
			[link.fromId, link.toId],
			[link.toId, link.fromId]
		] as const) {
			for (const parent of view.parentsOf(one)) {
				found.push(
					parentLink('L2', parent, other, parentThroughSibling(who(parent), who(one), who(other)))
				);
			}
		}
	}
	return found;
};

/** What `likelyCoParent` reads; a `KinshipGraph` is one. */
export interface CoParentGraph {
	people: readonly Pick<KinPerson, 'id' | 'birthDate'>[];
	parentEdges: readonly ParentEdge[];
	partnerEdges: readonly PartnerEdge[];
}

/** L3 as a question: the parent's one current partner, or null when none or several, the partnership began after the birth (a late partner's death before it leaves them out), the parent cap or the generation guard would refuse; missing dates keep it `likely`. */
export function likelyCoParent(
	graph: CoParentGraph,
	parentId: string,
	childId: string
): string | null {
	const birth = graph.people.find((person) => person.id === childId)?.birthDate;
	// A late partner counts only for a child born by the day of the death.
	const current = graph.partnerEdges.filter(
		(edge) => !edge.former && !fallsAfter(birth, edge.endDay)
	);
	const partners = new Set(
		current.flatMap((edge) =>
			edge.a === parentId ? [edge.b] : edge.b === parentId ? [edge.a] : []
		)
	);
	if (partners.size !== 1) return null;
	const [partnerId] = partners as Set<string>;
	if (partnerId === childId) return null;

	const parents = new Set(
		graph.parentEdges.filter((edge) => edge.childId === childId).map((edge) => edge.parentId)
	);
	// The exclusion rules' parent cap (docs/dev/02 §2.4), counting the chosen parent. A partner who
	// is a parent already fills a slot too, so they are never offered a second time.
	if (new Set([...parents, parentId]).size >= MAX_PARENTS) return null;

	// The other way round already: the partner is recorded as the child's own child.
	if (graph.parentEdges.some((edge) => edge.parentId === childId && edge.childId === partnerId)) {
		return null;
	}

	const partnership = current.filter(
		(edge) =>
			(edge.a === parentId && edge.b === partnerId) || (edge.a === partnerId && edge.b === parentId)
	);
	if (partnership.some((edge) => fallsAfter(edge.sinceDate, birth))) return null;

	return partnerId;
}

/** L3: only after a write, never on a review, and not when entered on the child's page, where the form already offered the partner. */
export const L3: Rule = (trigger: Trigger, view: SuggestionView): LinkSuggestion[] => {
	if (trigger.kind !== 'link-stored' || trigger.link.kind !== 'parent') return [];
	const { fromId: parentId, toId: childId } = trigger.link;
	if (trigger.enteredFrom === childId) return [];
	const partnerId = likelyCoParent(view, parentId, childId);
	if (!partnerId) return [];
	const who = (id: string) => ({ id, name: view.nameOf(id) });
	return [
		parentLink(
			'L3',
			partnerId,
			childId,
			partnerOfParent(who(partnerId), who(parentId), who(childId))
		)
	];
};
