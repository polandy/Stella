import { tick } from 'svelte';
import { photoAfterKey } from '#lib/media/photo-walk.js';

// Kept as ids, so a reload keeps the same photo open and the page closes it when gone (docs/dev/02 §2.4.2).
export class PhotoWalk {
	/** The photos being walked, and which one is open; null with the lightbox closed. */
	current = $state<{ ids: string[]; at: number; opener: HTMLElement } | null>(null);

	/** The id of the photo that is open, or null. */
	get photoId(): string | null {
		return this.current ? (this.current.ids[this.current.at] ?? null) : null;
	}

	open(ids: string[], at: number, opener: HTMLElement) {
		this.current = { ids, at: Math.max(0, at), opener };
	}

	step(by: -1 | 1) {
		const walk = this.current;
		if (walk) walk.at = (walk.at + by + walk.ids.length) % walk.ids.length;
	}

	/** The arrow keys step, except while a field has them. */
	onkeydown(event: KeyboardEvent) {
		const walk = this.current;
		if (!walk) return;
		const target = event.target as HTMLElement;
		const typing = target.matches('input, textarea, select') || target.isContentEditable;
		const next = photoAfterKey({ key: event.key, at: walk.at, count: walk.ids.length, typing });
		if (next !== null) walk.at = next;
	}

	/** Focus returns to the showing photo's tile, else the strip, once the dialog has gone, as the page is inert until then. */
	close() {
		const closing = this.current;
		this.current = null;
		if (!closing) return;
		const fromGrid = closing.opener.hasAttribute('data-photo-tile');
		void tick().then(() => {
			const tile = document.querySelector<HTMLElement>(
				`[data-photo-tile="${closing.ids[closing.at]}"]`
			);
			(fromGrid && tile ? tile : closing.opener).focus();
		});
	}
}
