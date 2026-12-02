import { getContext, setContext } from 'svelte';
import { createPendingWork, type PendingSink } from './pending-work';

// One store per tab via context, not a module singleton, as on the server a module is shared by every request (docs/dev/05 §5.7).

const CONTEXT_KEY = Symbol('pending-work');

/** What a page gets from context: somewhere to report to, and a reactive `busy`. */
export interface Pending extends PendingSink {
	/** Reactive — reading it inside `$derived` tracks whether anything is in flight. */
	readonly busy: boolean;
	/** Reactive — what the newest worded work is waiting for, or null for the generic words. */
	readonly label: string | null;
}

/** Creates the store for this tab and puts it in context. Call once, from the app shell. */
export function providePending(): Pending {
	const store = createPendingWork({ scheduler: globalThis });
	let busy = $state(store.busy());
	let label = $state(store.label());
	store.subscribe(() => {
		busy = store.busy();
		label = store.label();
	});

	const pending: Pending = {
		get busy() {
			return busy;
		},
		get label() {
			return label;
		},
		begin: store.begin,
		end: store.end
	};
	setContext(CONTEXT_KEY, pending);
	return pending;
}

/** The store provided by the app shell; throws outside it so a misplaced use fails loud. */
export function usePending(): Pending {
	const pending = getContext<Pending | undefined>(CONTEXT_KEY);
	if (!pending) throw new Error('usePending() called outside the app shell that provides it');
	return pending;
}
