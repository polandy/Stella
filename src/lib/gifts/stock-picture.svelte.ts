import { issueCommand } from '../commands/issue.svelte';
import { outbox } from '../pwa/outbox.svelte';
import { processStockPicture } from '../media/process-image';
import { ulid } from 'ulid';
import { pictureAfterAnswer, tapSlot, type CodeAnswer } from './code-form';
import {
	keptPictures,
	pictureChange,
	pictureSlot,
	suggestedPictures,
	type PickedPicture
} from './stock-picture-pick';

// The stock form's picture, between its row and its save; what it decides is in `stock-picture-pick.ts`.

export class StockPicture {
	/** The picture the item has on Stella, or null. */
	storedId = $state<string | null>(null);
	slot = $state.raw(pictureSlot(null));
	picked = $state.raw<PickedPicture | null>(null);
	/** A file is being shrunk; the form must not be saved without it. */
	busy = $state(false);

	/** A form opened on an item with the picture `storedId`, or on none. */
	reset(storedId: string | null): void {
		this.storedId = storedId;
		this.slot = pictureSlot(storedId);
		this.picked = null;
		this.busy = false;
	}

	take(picked: PickedPicture): void {
		this.picked = picked;
		this.slot = { ...this.slot, own: true };
	}

	/** One tap: the own picture goes, or the suggestion is left out or taken back. */
	tap(): void {
		this.slot = tapSlot(this.slot);
	}

	answer(answer: CodeAnswer | null): void {
		this.slot = pictureAfterAnswer(this.slot, answer);
	}

	get change() {
		return pictureChange(this.slot, this.picked, this.storedId);
	}

	/** The photos that follow a new item's add: the picked file, else the suggestion on show. */
	async kept() {
		const own = keptPictures(this.slot, this.picked);
		if (own.length > 0) return own;
		this.busy = true;
		const suggested = await suggestedPictures(this.slot, ulid(), processStockPicture);
		this.busy = false;
		return suggested;
	}

	/** Read at the tap, as the form may hold another item by the time Stella answers; run it once the edit is saved. */
	followUp(stockItemId: string, about: string): () => void {
		const change = this.change;
		return () => {
			if (change.kind !== 'set') return;
			const command = issueCommand({
				id: change.parentId,
				type: 'stock.pictureFor' as const,
				payload: { stockItemId }
			});
			void outbox.submit(command, [change.photo], about, undefined, true);
		};
	}
}
