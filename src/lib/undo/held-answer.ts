import type { SubmitFunction } from '$app/forms';
import type { Offer } from './pending-removals';
import { submitAction, type ActionFetch } from './submit-action';

// Does not submit: the store holds the answer one window and sends it after, so *Undo* costs no request; the form stays as is for JavaScript-off.

/** The one thing this needs from the removals store, so the rule is testable without it. */
export interface Holder {
	remove(removal: { key: string; label: string; commit: () => Promise<void>; offer?: Offer }): void;
}

export interface HeldAnswerDeps {
	holder: Holder;
	/** Injected so a test can answer without a network. */
	fetch: ActionFetch;
}

export interface HeldAnswer {
	/** The claim's identity, so the same claim reached twice is held once. */
	key: string;
	/** What the toast says while the window is open. */
	label: string;
	/** A step beside *Undo* in the toast, e.g. *Change day*. */
	offer?: Offer;
	/** Called before any await: a screen reading "no longer held" as "taken back" would restore the row while its write is in flight. */
	onSending: () => void;
	/** The answer went through: the row may leave for good. */
	onCommitted: () => void;
	/** The send failed. The row belongs back in the list; the store says why. */
	onFailed: (error: unknown) => void;
}

/** `use:enhance={heldAnswer(deps, answer)}`: cancels the submit, holds the answer for the undo window and sends it when that closes. */
export function heldAnswer(deps: HeldAnswerDeps, answer: HeldAnswer): SubmitFunction {
	return ({ action, formData, cancel }) => {
		// Nothing is posted now. From here the window owns this answer.
		cancel();
		deps.holder.remove({
			key: answer.key,
			label: answer.label,
			...(answer.offer ? { offer: answer.offer } : {}),
			commit: async () => {
				answer.onSending();
				try {
					await submitAction(deps.fetch, `${action.pathname}${action.search}`, formData);
				} catch (error) {
					answer.onFailed(error);
					throw error; // The store reports it; this only says where the row belongs.
				}
				answer.onCommitted();
			}
		});
	};
}
