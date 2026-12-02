import { claimEndpoints, confirmedClaimFor } from '#lib/kinship/claims.js';
import {
	deriveKinship,
	deriveKinshipForAll,
	variantFor,
	type DerivedKin
} from '#lib/kinship/kinship.js';
import { RELATION_FOR_TYPE_KEY } from '#lib/relationships/type-keys.js';
import { workedOutThrough } from '../reasons';
import { isDirected, type LinkSuggestion, type Rule, type Trigger } from '../types';
import type { SuggestionView } from '../view';

// K1 (docs/dev/02 §2.4.1): the one rule suppression 2 does not apply to; reviews only, never after a write.

/** The relatives worked out for whoever the trigger is about, each paired with its subject. */
function relativesInScope(trigger: Trigger, view: SuggestionView): [string, DerivedKin][] {
	switch (trigger.kind) {
		case 'link-stored':
			return [];
		case 'person-reviewed':
			return deriveKinship(view, trigger.subjectId).map((kin) => [trigger.subjectId, kin]);
		case 'household-reviewed':
			return [...deriveKinshipForAll(view)].flatMap(([subjectId, relatives]) =>
				relatives.map((kin): [string, DerivedKin] => [subjectId, kin])
			);
	}
}

export const K1: Rule = (trigger: Trigger, view: SuggestionView): LinkSuggestion[] => {
	const people = new Map(view.people.map((person) => [person.id, person]));
	return relativesInScope(trigger, view).flatMap(([subjectId, kin]) => {
		// A step term is corrected to a direct link on the profile, never entered as it is.
		const confirmed = confirmedClaimFor(kin.term);
		const relation = confirmed && RELATION_FOR_TYPE_KEY[confirmed.typeKey];
		if (!confirmed || !relation) return [];
		const { fromId, toId } = claimEndpoints(confirmed, subjectId, kin.personId);
		const via = kin.viaIds.map((id) => ({ id, name: view.nameOf(id) }));
		// The sentence names the elder where there is one, and otherwise the relative.
		const named = people.get(isDirected(relation) ? fromId : toId);
		return [
			{
				kind: 'link',
				ruleId: 'K1',
				confidence: 'certain',
				relation,
				fromId,
				toId,
				reason: workedOutThrough(via),
				variant: named ? variantFor(named) : 'neutral',
				dismissed: null
			}
		];
	});
};
