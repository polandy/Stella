import { K1 } from './rules/kin';
import { L1, L2, L3 } from './rules/links';
import { isDerivable, isRefusedByRules } from './suppressions';
import type { Confidence, Rule, RuleId, Suggestion, Trigger } from './types';
import { claimKey } from './claims';
import type { SuggestionView } from './view';

// Suppressions live here, not in the rules, as a rule that filters can forget to; pure, and the view is already scoped, so it only refuses to name a person the view lacks (docs/dev/04 ADR-055).

/** Which rules answer which trigger. A new rule is a row here, not an edit to a shared switch. */
const RULES: Record<Trigger['kind'], readonly Rule[]> = {
	// L3 is a guess, so it answers a write only (docs/dev/02 §2.4.1).
	'link-stored': [L1, L2, L3],
	'person-reviewed': [L1, L2, K1],
	'household-reviewed': [L1, L2, K1]
};

/** Within one confidence, what follows from an entry comes before what is only worked out. */
const RULE_RANK: Record<RuleId, number> = { L1: 0, L2: 1, L3: 2, K1: 3 };

/** Closeness of a claim to certainty, most certain first — the order suggestions are shown in. */
const CONFIDENCE_RANK: Record<Confidence, number> = {
	certain: 0,
	likely: 1,
	possible: 2
};

/** Only dismissal can stand down, into a marking, so *show dismissed* can take a *no* back. */
export interface EvaluateOptions {
	/** List declined claims too, each carrying `dismissedAt`, instead of dropping them. */
	includeDismissed?: boolean;
}

/** Suppressions 1–5: hard drops in every run. */
function suppressed(suggestion: Suggestion, view: SuggestionView): boolean {
	const { fromId, toId, relation } = suggestion;
	return (
		fromId === toId ||
		!view.has(fromId) ||
		!view.has(toId) ||
		view.isLinked(fromId, toId) ||
		// K1 offers what is derived on purpose — asked for, and stored only on *Accept*.
		(suggestion.ruleId !== 'K1' && isDerivable(view, relation, fromId, toId)) ||
		isRefusedByRules(view, relation, fromId, toId)
	);
}

/** Suppression 6: dropped by default, marked with its decline when the caller asked to see what was declined. */
function answered(suggestion: Suggestion, view: SuggestionView): Suggestion {
	const dismissed = view.answerTo(suggestion.relation, suggestion.fromId, suggestion.toId);
	return dismissed === null ? suggestion : { ...suggestion, dismissed };
}

/** Confidence, then rule, then names, so the list is the same on every run. */
function order(x: Suggestion, y: Suggestion, view: SuggestionView): number {
	return (
		CONFIDENCE_RANK[x.confidence] - CONFIDENCE_RANK[y.confidence] ||
		RULE_RANK[x.ruleId] - RULE_RANK[y.ruleId] ||
		view.nameOf(x.fromId).localeCompare(view.nameOf(y.fromId)) ||
		view.nameOf(x.toId).localeCompare(view.nameOf(y.toId))
	);
}

/** One row per claim, keeping the first, so a question is asked once however many rules reached it. */
export function oneRowPerClaim(suggestions: readonly Suggestion[]): Suggestion[] {
	const claimed = new Set<string>();
	return suggestions.filter((suggestion) => {
		const claim = claimKey(suggestion.relation, suggestion.fromId, suggestion.toId);
		if (claimed.has(claim)) return false;
		claimed.add(claim);
		return true;
	});
}

/** What Stella offers for `trigger`; nothing is written, the use-case re-runs every guard on the answer. */
export function evaluate(
	trigger: Trigger,
	view: SuggestionView,
	options: EvaluateOptions = {}
): Suggestion[] {
	return evaluateAll([trigger], view, options);
}

/** `evaluate` for a batch's links: one list, a claim two links reach asked once. */
export function evaluateAll(
	triggers: readonly Trigger[],
	view: SuggestionView,
	options: EvaluateOptions = {}
): Suggestion[] {
	const found = triggers
		.flatMap((trigger) => RULES[trigger.kind].flatMap((rule) => rule(trigger, view)))
		.filter((suggestion) => !suppressed(suggestion, view))
		.map((suggestion) => answered(suggestion, view))
		.filter((suggestion) => options.includeDismissed || suggestion.dismissed === null)
		.sort((x, y) => order(x, y, view));
	// Ordering runs first, so the row that survives a duplicated claim is the most certain one.
	return oneRowPerClaim(found);
}
