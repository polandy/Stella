// *Held* (undo window open) versus *sent*: both count against the header, only a sent one may remove its row (docs/dev/02 §2.4.1).

/** `sending` exists because pending stops the instant the window closes, which would look like an undo. */
export type AnswerState = 'held' | 'sending' | 'sent';

/** One claim answered in this visit. */
export interface AnsweredClaim {
	answer: 'accept' | 'decline';
	state: AnswerState;
}

/** Claims answered in this visit, keyed by `answerKey`. Undone claims are removed. */
export type AnsweredClaims = Record<string, AnsweredClaim>;

/** How many claims have left the list — held and sent alike, since the reader sees no difference. */
export const answeredCount = (answered: AnsweredClaims): number => Object.keys(answered).length;

/** True when every one of these claims was answered *and* sent, so the group is done with. */
export const allSent = (answered: AnsweredClaims, keys: readonly string[]): boolean =>
	keys.length > 0 && keys.every((key) => answered[key]?.state === 'sent');

/** Observed, as Undo is pressed in the toast; only a `held` claim can have been taken back. */
export const wasTakenBack = (claim: AnsweredClaim, stillPending: boolean): boolean =>
	!stillPending && claim.state === 'held';
