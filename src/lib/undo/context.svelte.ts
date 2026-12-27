import { deserialize } from '$app/forms';
import { ActionFailedError, refusalMessage } from './submit-action';
import { getContext, setContext } from 'svelte';
import {
	createPendingRemovals,
	type NoticeAction,
	type NoticeLink,
	type Removal,
	type RemovalsSnapshot
} from './pending-removals';
import { useTranslate } from '#lib/i18n/context.svelte.js';

// One store per tab via context, not a module singleton: on the server a module is shared by every request, and a removal must never leak.

const CONTEXT_KEY = Symbol('pending-removals');

/** The server's own reason for refusing, where the action gave one. */
export function refusedFor(error: unknown): string | null {
	if (!(error instanceof ActionFailedError) || error.answer === undefined) return null;
	const result = deserialize(error.answer);
	return result.type === 'failure' ? refusalMessage(result.data) : null;
}

/** What a component gets from context; `snapshot` is reactive. */
export interface Removals {
	readonly snapshot: RemovalsSnapshot;
	remove(removal: Removal): void;
	undo(key: string): void;
	/** Takes the offer a toast carries beside Undo (`Removal.offer`). */
	accept(key: string): void;
	flush(): Promise<void>;
	/** Reactive — reading it inside `$derived` tracks the pending list. */
	isPending(key: string): boolean;
	/** Returns the notice's id (`RemovalsSnapshot.notices`). */
	notify(text: string, takeBack?: () => void, action?: NoticeAction): number;
	/** Focus the *Undo* of `noticeId` once rendered; false when the notice is gone or has no Undo. */
	focusNoticeUndo(noticeId: number): boolean;
	/** A message with a link to what it announces — *Lena Köhler added · Open*. */
	notifyWithLink(text: string, link: NoticeLink, windowMs?: number): void;
	/** *Undo* on a notice announcing something that can be taken back. */
	takeBack(noticeId: number): void;
	/** The step on a notice offers beside Undo (`NoticeAction`). */
	act(noticeId: number): void;
	/** Stops the windows while the reader is at the toasts; `release` lets them run again. */
	hold(): void;
	release(): void;
}

/** Call once, from the app shell inside the root layout, so the toast speaks the viewer's language. */
export function provideRemovals(): Removals {
	const t = useTranslate();
	const store = createPendingRemovals({
		scheduler: globalThis,
		onCommitFailed: (_removal, error) => store.notify(refusedFor(error) ?? t('common.removeFailed'))
	});
	let snapshot = $state.raw(store.snapshot());
	store.subscribe(() => (snapshot = store.snapshot()));

	const removals: Removals = {
		get snapshot() {
			return snapshot;
		},
		remove: store.remove,
		undo: store.undo,
		accept: store.accept,
		flush: store.flush,
		isPending: (key) => snapshot.removals.some((removal) => removal.key === key),
		notify: store.notify,
		focusNoticeUndo: (noticeId) => {
			const button = document.querySelector<HTMLElement>(`[data-notice-undo="${noticeId}"]`);
			button?.focus();
			return !!button;
		},
		notifyWithLink: store.notifyWithLink,
		takeBack: store.takeBack,
		act: store.act,
		hold: store.hold,
		release: store.release
	};
	setContext(CONTEXT_KEY, removals);
	return removals;
}

/** The store provided by the app shell; throws outside it so a misplaced use fails loud. */
export function useRemovals(): Removals {
	const removals = getContext<Removals | undefined>(CONTEXT_KEY);
	if (!removals) throw new Error('useRemovals() called outside the app shell that provides it');
	return removals;
}
