import { browser } from '$app/env';
import { afterNavigate, beforeNavigate, goto, pushState } from '$app/navigation';
import { onMount, tick, untrack } from 'svelte';
import type { MediaQuery } from 'svelte/reactivity';
import { AskHeld } from '#lib/components/stream/ask-held.svelte.js';
import type { ComposerState } from '#lib/stream/composer-state.js';
import { draftWaiting, giveBack, takeDrafts } from '#lib/stream/given-back.js';
import {
	LeftComposers,
	holdsDraft,
	startingFrom,
	withStartedSince,
	type LeftComposer
} from '#lib/stream/left-composer.js';

const composers = new LeftComposers();

/** Home's composer across *Back* and the 48rem switch; call once from the page's script and pass `capture` and `restore` to its snapshot. */
export class ComposerReturn {
	/** The mounted composer, bound by the page. */
	composer:
		{ settled(): Promise<void>; leaving(remount?: boolean): LeftComposer | null } | undefined =
		$state.raw();
	/** What the composer mounted next starts from. */
	left: LeftComposer | null = $state.raw(null);
	/** Bumped to mount the composer anew from `left`. */
	count = $state(0);
	/** What *Ask* holds, outliving the composer's remounts. */
	readonly ask = new AskHeld();
	#fromElsewhere = false;
	#isSheetNeeded = () => false;
	#isEditing = () => false;
	#isGone = false;
	/** Taken back while a kept moment was open for editing. */
	#afterEdit: ComposerState | null = null;
	/** A given-back draft is in the field or waits for it, so a snapshot goes below it. */
	#isGiven = false;
	/** No composer has started from it yet, so `left` is all that holds it. */
	#isUnstarted = false;

	constructor(readonly userId: () => string) {
		const id = userId();
		const waiting = browser ? draftWaiting(id) : null;
		if (waiting) this.#receive(waiting);
		onMount(() => {
			const stop = takeDrafts(this.#takeBack);
			// The page being left can hand one over after this one was set up.
			const late = draftWaiting(id);
			if (late) this.#receive(late);
			return () => {
				stop();
				this.#isGone = true;
				this.setAside();
				if (this.#afterEdit) void giveBack(id, this.#afterEdit, async () => {});
			};
		});
		// A person the address names wins over choices held without a draft.
		beforeNavigate(({ to }) => {
			if (to?.url.searchParams.has('about') && this.left && !holdsDraft(this.left.state))
				this.left = null;
		});
		// SvelteKit calls this before it restores the snapshot.
		afterNavigate(({ from, to }) => {
			this.#fromElsewhere = from?.route.id !== to?.route.id;
		});
	}

	/** Asks the palette's question, and moves what is unsaved along when the layout switches (docs/dev/02 §2.22.1). */
	followLayout(
		phone: MediaQuery,
		page: () => { sheetOpen: boolean; asked: string | null; editing: boolean }
	): void {
		this.#isSheetNeeded = () => phone.current && !page().sheetOpen;
		this.#isEditing = () => page().editing;
		const asked = $derived(page().asked);
		$effect(() => {
			const q = asked;
			if (q) untrack(() => this.ask.take(q));
		});
		let wasPhone = phone.current;
		// Before the DOM changes, while the composer being replaced is still mounted.
		$effect.pre(() => {
			const isPhone = phone.current;
			untrack(() => {
				if (isPhone === wasPhone) return;
				wasPhone = isPhone;
				// With no composer mounted, what an earlier switch carried is still waiting.
				if (this.composer) this.left = this.composer.leaving(true);
				if (!isPhone || page().sheetOpen) return;
				// A phone shows the composer only in the sheet, so it opens for what would be missed.
				const left = this.left;
				if ((left && (holdsDraft(left.state) || left.undo)) || this.ask.holdsSomething)
					void tick().then(() => pushState('', { compose: true }));
				else this.ask.reset();
			});
		});
		let wasOpen = false;
		// A sheet closed on a phone forgets *Ask*, so the pencil opens on the moment.
		$effect(() => {
			const open = page().sheetOpen;
			untrack(() => {
				if (wasOpen && !open && phone.current) this.ask.reset();
				wasOpen = open;
			});
		});
	}

	/** The draft of a save taken back, in the field again with the focus (docs/dev/02 §2.23). */
	#takeBack = async (draft: ComposerState): Promise<void> => {
		// One on its way would clear the field once it is saved.
		await this.composer?.settled();
		if (this.#isGone) return giveBack(this.userId(), draft, () => goto('/?compose'));
		// A kept moment open for editing stays; the draft follows once that is done.
		if (this.#isEditing()) {
			this.#afterEdit = withStartedSince(draft, this.#afterEdit);
			return;
		}
		this.#receive(draft);
		if (this.#isSheetNeeded()) pushState('', { compose: true });
		await tick();
		document.querySelector<HTMLElement>('[data-moment-body]')?.focus();
	};

	/** Puts `draft` above what the composer holds. */
	#receive(draft: ComposerState): void {
		// With no composer mounted, what a phone's sheet held is still waiting.
		const now = this.composer ? this.composer.leaving(true) : this.left;
		this.left = {
			...(now ?? startingFrom(draft)),
			state: withStartedSince(draft, now?.state ?? null)
		};
		this.count++;
		this.#isGiven = true;
		this.#isUnstarted = true;
	}

	/** The kept moment is done with: a draft taken back meanwhile has the field now. */
	editEnded = async (): Promise<void> => {
		const draft = this.#afterEdit;
		if (!draft) return;
		this.#afterEdit = null;
		await tick();
		await this.#takeBack(draft);
	};

	/** The replacement has started from it. */
	carried = (): void => {
		this.left = null;
		this.#isUnstarted = false;
	};

	/** Makes way for a kept moment or for leaving; a given-back draft no composer has had waits. */
	setAside = (): void => {
		if (this.#isUnstarted && this.left)
			this.#afterEdit = withStartedSince(this.left.state, this.#afterEdit);
		this.carried();
	};

	capture = (): string | null => composers.leave(this.userId(), this.composer?.leaving() ?? null);

	restore = async (key: string | null): Promise<void> => {
		// *Back* between two states of the open page keeps its composer, whose text is newer.
		if (!this.#fromElsewhere) return;
		const taken = composers.take(this.userId(), key);
		if (!taken) return;
		const given = this.#isGiven ? (this.composer?.leaving(true) ?? this.left) : null;
		this.left = given ? { ...taken, state: withStartedSince(given.state, taken.state) } : taken;
		this.count++;
		await tick();
		// Only that one mount starts from it; a given-back draft waits for one.
		if (!this.#isUnstarted) this.left = null;
	};
}
