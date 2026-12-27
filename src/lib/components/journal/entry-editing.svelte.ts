import { goto, preloadData } from '$app/navigation';
import type { Translate } from '#lib/i18n/translate.js';
import { editOf, isEdited, type EditableEntry, type EntryEdit } from '#lib/story/entry-edit.js';
import type { Removals } from '#lib/undo/context.svelte.js';
import { removalKey } from '#lib/undo/keys.js';
import { focusMoment } from '#lib/undo/moment-toast.svelte.js';
import { tick } from 'svelte';
import { discardedEdits, openJournal } from './discarded';

interface Deps {
	removals: Pick<Removals, 'notify' | 'flush' | 'isPending' | 'undo'>;
	t: Translate;
	/** Whose journal or page the entries are on. */
	contactId: string;
	/** Whether the entry is on screen, so its editor can open. */
	shows: (entryId: string) => boolean;
	/** An editor opened. */
	onOpen?: () => void;
}

/** The one entry being edited on a page, and the way back to an edit that was cancelled (docs/dev/02 §2.20). */
export class EntryEditing {
	current = $state<EntryEdit | null>(null);
	/** A save is on its way: until it is answered no other editor takes its place. */
	saving = $state(false);
	/** The edit *Undo* brought back, whose text takes the cursor. */
	broughtBack: EntryEdit | null = null;
	readonly #deps: Deps;

	constructor(deps: Deps) {
		this.#deps = deps;
	}

	/** Takes back cancelled edits while the page is on screen; returns how it stops. */
	listen(): () => void {
		return discardedEdits.place(this.#deps.contactId, (edit) => {
			if (this.saving || !this.#deps.shows(edit.id)) return false;
			this.putAway();
			this.broughtBack = edit;
			this.#open(edit);
			return true;
		});
	}

	isOn(entryId: string): boolean {
		return this.current?.id === entryId;
	}

	start(entry: EditableEntry): void {
		if (this.saving) return;
		this.putAway();
		this.#open(editOf(entry));
	}

	/** Closes the editor; a change is offered back by a toast. */
	putAway(): void {
		if (this.saving || !this.current) return;
		const left = this.current;
		this.current = null;
		if (isEdited(left)) this.#offer(left);
	}

	/** The entry is being removed: one *Undo* brings it back with its changes; returns what that does once it is back. */
	setAside(entryId: string): () => void {
		const left = !this.saving && this.current?.id === entryId ? this.current : null;
		if (left) this.current = null;
		return () => void (left && isEdited(left) ? this.#bringBack(left) : this.#focusRow(entryId));
	}

	/** *Cancel*: the focus goes back to the pencil the editor opened from. */
	async cancel(): Promise<void> {
		const left = this.current;
		if (this.saving || !left) return;
		this.putAway();
		await tick();
		const pencil = document.querySelector(`[data-edits="${left.id}"]`);
		if (pencil instanceof HTMLElement) pencil.focus();
	}

	/** The edit is saved. */
	done(): void {
		this.current = null;
		this.saving = false;
	}

	/** The row takes the focus, unless its editor opened meanwhile and has it. */
	async #focusRow(entryId: string): Promise<void> {
		await tick();
		if (!this.isOn(entryId)) await focusMoment(entryId);
	}

	#open(edit: EntryEdit): void {
		this.current = edit;
		this.#deps.onOpen?.();
	}

	#offer(left: EntryEdit): void {
		const { removals, t } = this.#deps;
		removals.notify(t('journal.changesDiscarded'), () => void this.#bringBack(left));
	}

	async #bringBack(left: EntryEdit): Promise<void> {
		const { removals, t, contactId } = this.#deps;
		if (this.saving) return this.#offer(left);
		// Its own removal is taken back, as opening the journal would send it.
		const removal = removalKey('journal', left.id);
		if (removals.isPending(removal)) removals.undo(removal);
		try {
			const way = { flush: () => removals.flush(), preloadData, goto };
			const open = () => openJournal(way, contactId);
			const isBack = await discardedEdits.give(contactId, left, open);
			// Somebody removed the moment meanwhile: there is nothing left to change.
			if (!isBack) removals.notify(t('undo.failed'));
		} catch {
			// The journal could not be read: the change stays on offer.
			this.#offer(left);
		}
	}
}
