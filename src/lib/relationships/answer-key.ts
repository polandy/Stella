import { claimKey, pairKey } from '../suggestions/claims';
import type { Relation } from '../suggestions/types';
import { removalKey } from '../undo/keys';

/** The undo-window key, from `(relation, pair)` rather than the rule, so one claim is never held twice (ADR-117). */
export const answerKey = (relation: Relation, fromId: string, toId: string): string =>
	removalKey('suggestion', claimKey(relation, fromId, toId));

/** The fragment a no-JavaScript answer lands on, beside the answered row; only fragment-safe characters. */
export const answerAnchor = (relation: Relation, fromId: string, toId: string): string =>
	`claim-${relation}-${pairKey(fromId, toId).replace(' ', '-')}`;

/** What `answerAnchor` produces, and the only thing a redirect will append. */
export const ANSWER_ANCHOR_PATTERN = /^claim-[A-Za-z0-9-]+$/;

/** The hidden field the anchor travels in, like the return location beside it. */
export const ANSWER_ANCHOR_FIELD = 'anchor';

/** Where a no-JavaScript answer returns to: the place, plus the row, if it is really one. */
export function withAnchor(path: string, carried: FormDataEntryValue | null): string {
	return typeof carried === 'string' && ANSWER_ANCHOR_PATTERN.test(carried)
		? `${path}#${carried}`
		: path;
}
