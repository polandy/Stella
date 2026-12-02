import { deriveKinship, type KinTerm } from '#lib/kinship/kinship.js';
import { MAX_PARENTS } from '#lib/relationships/exclusions.js';
import type { Relation } from './types';
import type { SuggestionView } from './view';

// Applied by the engine, never inside a rule: forgetting one stores a link that replaces a derived one for good.

/** Compared on the relation, not the pair, so a step-parent pair still gets a parent offer; half-sibling counts as sibling, step terms do not; parent has no derived term, on purpose. */
const TERMS_MEANING: Partial<Record<Relation, readonly KinTerm[]>> = {
	parent: [],
	sibling: ['sibling', 'half-sibling']
};

/** Whether kinship already names this relation, so it must not be offered (suppression 2). */
export function isDerivable(
	view: SuggestionView,
	relation: Relation,
	subjectId: string,
	objectId: string
): boolean {
	const terms = TERMS_MEANING[relation] ?? [];
	if (terms.length === 0) return false;
	return deriveKinship(view, objectId).some(
		(kin) => kin.personId === subjectId && terms.includes(kin.term)
	);
}

/** Whether storing this claim would be refused (suppression 5, the parent cap). */
export function isRefusedByRules(
	view: SuggestionView,
	relation: Relation,
	_subjectId: string,
	objectId: string
): boolean {
	return relation === 'parent' && view.parentsOf(objectId).size >= MAX_PARENTS;
}
