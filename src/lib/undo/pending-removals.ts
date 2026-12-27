// A removal is held, hidden, for one toast window and sent only when it closes or the page is left (docs/dev/04 §4.9); timer and request are injected.

/** How long a removal can be taken back, in milliseconds. */
export const UNDO_WINDOW_MS = 8000;

/** The timer the store schedules on — `globalThis` in the browser, a fake in tests. */
export interface Scheduler {
	setTimeout(fn: () => void, ms: number): unknown;
	clearTimeout(handle: unknown): void;
}

/** Beside Undo, e.g. *Brunner too? [Yes]* (docs/dev/02 §2.2.4.5); taken at most once. */
export interface Offer {
	label: string;
	accept: () => void;
}

/** One thing waiting to be removed. `commit` performs the real removal and rejects if it failed. */
export interface Removal {
	/** Identifies the item on screen, e.g. `journal:<id>`, so the list can hide it. */
	key: string;
	/** What the toast says, e.g. "Removed entry". */
	label: string;
	commit: () => Promise<void> | void;
	offer?: Offer;
	/** The item is back on screen: *Undo* was taken, so the reader can be led to it. */
	onUndone?: () => void;
}

/** `undoable` when it announces an addition that *Undo* takes back via `takeBack(id)`. */
export interface Notice {
	id: number;
	text: string;
	undoable: boolean;
	/** Where what it announces can be opened — *Lena Köhler added · Open* — or null. */
	link: NoticeLink | null;
	/** The label of a step on from what it announces, beside Undo — *Write a moment* — or null. */
	action: string | null;
	/** Whether *Undo* can run right now; absent when it always can. */
	canTakeBack?: (() => boolean) | undefined;
}

/** What a notice with *Undo* may carry besides. */
export interface NoticeExtras {
	link?: NoticeLink | null;
	canTakeBack?: () => boolean;
}

/** A step a notice offers on from what it announces; taking it closes the notice. */
export interface NoticeAction {
	label: string;
	run: () => void;
}

/** A link a notice carries to what it announces. */
export interface NoticeLink {
	label: string;
	href: string;
	/** Opens beside the page, which keeps what is typed on it. */
	newTab?: boolean;
}

/** What a toast region renders: removals carry *Undo*, notices are read-only. */
export interface RemovalsSnapshot {
	removals: readonly Removal[];
	notices: readonly Notice[];
}

export interface PendingRemovals {
	/** Hides the item and starts its window. A key already pending is left alone. */
	remove(removal: Removal): void;
	/** Takes a pending removal back; unknown keys are ignored. */
	undo(key: string): void;
	/** Takes the offer beside Undo, once; the window runs on. Unknown keys are ignored. */
	accept(key: string): void;
	/** Commits everything still pending — called when the page is left. */
	flush(): Promise<void>;
	isPending(key: string): boolean;
	/** With `takeBack` the notice carries *Undo* for something done, which `takeBack` reverses and reports its own failure; returns the notice id. */
	notify(text: string, takeBack?: () => void, action?: NoticeAction, extras?: NoticeExtras): number;
	/** With a link to what was just made, for one window or `windowMs` when only a pointer. */
	notifyWithLink(text: string, link: NoticeLink, windowMs?: number): void;
	/** *Undo* on an undoable notice: drops it and runs its `takeBack`, once. Otherwise a no-op. */
	takeBack(noticeId: number): void;
	/** The step a notice offers: drops it and runs the step, once. Otherwise a no-op. */
	act(noticeId: number): void;
	/** Stops every window while the toasts are hovered or focused, so Undo cannot run out (WCAG 2.2.1); a second hold is a no-op. */
	hold(): void;
	/** Lets the windows run again, each from a full window. A release without a hold is a no-op. */
	release(): void;
	snapshot(): RemovalsSnapshot;
	/** Called after every change; returns the unsubscribe. */
	subscribe(listener: () => void): () => void;
}

/** What the store is built from; only the app shell supplies the real timer. */
export interface PendingRemovalsDeps {
	scheduler: Scheduler;
	windowMs?: number;
	/** A failed commit is reported here; the item is already back on screen by then. */
	onCommitFailed: (removal: Removal, error: unknown) => void;
}

interface Pending {
	removal: Removal;
	timer: unknown;
}

interface ShownNotice {
	notice: Notice;
	timer: unknown;
	/** How long it stands, when not one undo window. */
	windowMs?: number;
	takeBack?: () => void;
	action?: NoticeAction;
}

/** Builds the store the app shell holds for one browser tab. */
export function createPendingRemovals(deps: PendingRemovalsDeps): PendingRemovals {
	const { scheduler, onCommitFailed } = deps;
	const windowMs = deps.windowMs ?? UNDO_WINDOW_MS;
	const pending = new Map<string, Pending>();
	const notices: ShownNotice[] = [];
	const listeners = new Set<() => void>();
	let nextNoticeId = 1;
	let held = false;

	const changed = () => {
		for (const listener of listeners) listener();
	};

	/** Runs the real removal; a failure is reported, never swallowed, and the item is back by then. */
	async function perform(removal: Removal) {
		try {
			await removal.commit();
		} catch (error) {
			onCommitFailed(removal, error);
		}
	}

	function windowClosed(entry: Pending) {
		pending.delete(entry.removal.key);
		changed();
		void perform(entry.removal);
	}

	function armRemoval(entry: Pending) {
		entry.timer = held ? undefined : scheduler.setTimeout(() => windowClosed(entry), windowMs);
	}

	function armNotice(shown: ShownNotice) {
		shown.timer = held
			? undefined
			: scheduler.setTimeout(() => dismissNotice(shown.notice.id), shown.windowMs ?? windowMs);
	}

	function dismissNotice(id: number) {
		const index = notices.findIndex((shown) => shown.notice.id === id);
		if (index === -1) return;
		notices.splice(index, 1);
		changed();
	}

	function show(shown: ShownNotice): number {
		armNotice(shown);
		notices.push(shown);
		changed();
		return shown.notice.id;
	}

	return {
		remove(removal) {
			if (pending.has(removal.key)) return;
			const entry: Pending = { removal, timer: undefined };
			armRemoval(entry);
			pending.set(removal.key, entry);
			changed();
		},
		undo(key) {
			const entry = pending.get(key);
			if (!entry) return;
			scheduler.clearTimeout(entry.timer);
			pending.delete(key);
			changed();
			entry.removal.onUndone?.();
		},
		accept(key) {
			const entry = pending.get(key);
			const offer = entry?.removal.offer;
			if (!entry || !offer) return;
			entry.removal = { ...entry.removal, offer: undefined };
			changed();
			offer.accept();
		},
		async flush() {
			// Everything leaves the list before the first request goes out, so a second flush
			// (navigation and pagehide can both fire) never sends a removal twice.
			const entries = [...pending.values()];
			for (const entry of entries) scheduler.clearTimeout(entry.timer);
			pending.clear();
			if (entries.length) changed();
			for (const entry of entries) await perform(entry.removal);
		},
		isPending: (key) => pending.has(key),
		notify(text, takeBack, action, extras) {
			return show({
				notice: {
					id: nextNoticeId++,
					text,
					undoable: takeBack !== undefined,
					link: extras?.link ?? null,
					action: action?.label ?? null,
					canTakeBack: extras?.canTakeBack
				},
				timer: undefined,
				takeBack,
				action
			});
		},
		notifyWithLink(text, link, ownWindowMs) {
			void show({
				notice: { id: nextNoticeId++, text, undoable: false, link, action: null },
				timer: undefined,
				windowMs: ownWindowMs
			});
		},
		takeBack(noticeId) {
			const shown = notices.find((candidate) => candidate.notice.id === noticeId);
			if (!shown?.takeBack) return;
			scheduler.clearTimeout(shown.timer);
			dismissNotice(noticeId);
			shown.takeBack();
		},
		act(noticeId) {
			const shown = notices.find((candidate) => candidate.notice.id === noticeId);
			if (!shown?.action) return;
			scheduler.clearTimeout(shown.timer);
			dismissNotice(noticeId);
			shown.action.run();
		},
		hold() {
			if (held) return;
			held = true;
			for (const entry of pending.values()) scheduler.clearTimeout(entry.timer);
			for (const shown of notices) scheduler.clearTimeout(shown.timer);
		},
		release() {
			if (!held) return;
			held = false;
			for (const entry of pending.values()) armRemoval(entry);
			for (const shown of notices) armNotice(shown);
		},
		snapshot: () => ({
			removals: [...pending.values()].map((entry) => entry.removal),
			notices: notices.map((shown) => shown.notice)
		}),
		subscribe(listener) {
			listeners.add(listener);
			return () => listeners.delete(listener);
		}
	};
}
