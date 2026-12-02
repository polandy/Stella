import type { Relation } from './types';

// Claims and the dismissal log (docs/dev/04 ADR-117): keyed by the claim, never the rule, so a *no* stays answered; a dismissal constrains only what is offered, never what is derived.

/** Separates the relation from the pair, so one claim has exactly one key. */
const CLAIM_SEPARATOR = '|';

/** A pair named the same way from either end, for comparing and for keying a dismissal. */
export const pairKey = (x: string, y: string) => (x < y ? `${x} ${y}` : `${y} ${x}`);

/** Who in the household declined a claim, and when. */
export interface Answer {
	at: number;
	/** The member who clicked. The *no* belongs to the household; the name is for the trail. */
	by: string;
}

/** One declined claim, as the household's log holds it. */
export interface Dismissal {
	relation: Relation;
	/** The ordered-pair key the view computes, so either end names the same row. */
	pairKey: string;
	dismissedAt: number;
	dismissedBy: string;
}

/** The identity of a claim: this relation over these two people, from either end. */
export const claimKey = (relation: Relation, x: string, y: string): string =>
	`${relation}${CLAIM_SEPARATOR}${pairKey(x, y)}`;

/** The household's answer to this claim, or null while it stands unanswered. */
export type AnswerTo = (relation: Relation, x: string, y: string) => Answer | null;

/** Indexes the household's log into the question the engine asks of it. */
export function indexDismissals(dismissals: readonly Dismissal[]): AnswerTo {
	const byClaim = new Map(
		dismissals.map((d): [string, Answer] => [
			`${d.relation}${CLAIM_SEPARATOR}${d.pairKey}`,
			{ at: d.dismissedAt, by: d.dismissedBy }
		])
	);
	return (relation, x, y) => byClaim.get(claimKey(relation, x, y)) ?? null;
}
