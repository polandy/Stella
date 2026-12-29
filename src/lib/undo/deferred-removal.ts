import type { PendingSink } from '../sync/pending-work';
import { whilePending } from '../sync/pending';
import { removalKey, type RemovalKind } from './keys';
import type { Removal } from './pending-removals';
import { ActionFailedError, actionAt, submitAction, type ActionFetch } from './submit-action';

// Outside the component because it holds a rule: only the commit counts as work (docs/dev/05 §5.7).

/** One press of a remove button, before anything has been sent. */
export interface RemovalRequest {
	/** With `id`, the key the surrounding list checks to hide the row. */
	kind: RemovalKind;
	id: string;
	/** What the toast says while Undo is on offer, e.g. "Date removed". */
	label: string;
	/** The form action the button would have posted to, e.g. `?/removeDate`. */
	action: string;
	/** The action's own fields, as the form carried them. */
	body: FormData;
}

export interface DeferredRemovalDeps {
	/** The address the button was pressed at, which a relative `action` is meant for. */
	address: string;
	fetch: ActionFetch;
	/** Brings the screen behind the removal up to date — `invalidateAll` in the app. */
	reload: () => Promise<void>;
	/** Told about the commit; the undo window is never counted, as nothing is on its way and thinking is not slowness. */
	pending?: PendingSink;
}

/** A 404 means another tab or member removed it first, so it resolves and reloads silently; any other refusal rejects and the row comes back. */
export async function removeThroughAction(
	fetch: ActionFetch,
	action: string,
	body: FormData
): Promise<void> {
	try {
		await submitAction(fetch, action, body);
	} catch (error) {
		if (error instanceof ActionFailedError && error.status === 404) return;
		throw error;
	}
}

/** Nothing happens until the store calls `commit` (window closed or page left); a failed commit rejects and the row comes back. */
export function deferredRemoval(request: RemovalRequest, deps: DeferredRemovalDeps): Removal {
	const { fetch, reload, pending } = deps;
	// Read now: a *Back* moves the address before the router has stepped forward again.
	const action = actionAt(deps.address, request.action);
	const remove = async () => {
		try {
			await removeThroughAction(fetch, action, request.body);
		} catch (error) {
			// A refusal says the page is stale, so it is brought up to date before the reason shows.
			if (error instanceof ActionFailedError && error.answer !== undefined) await reload();
			throw error;
		}
		await reload();
	};
	return {
		key: removalKey(request.kind, request.id),
		label: request.label,
		commit: () => (pending ? whilePending(pending, remove) : remove())
	};
}
