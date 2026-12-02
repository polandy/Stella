import { withPage, type GlimpsePhoto, type GlimpseScope } from '#lib/immich/strip.js';
import { fetchGlimpse } from './immich-glimpse';

// A linked person's Immich photos, twelve at a time (docs/dev/02 §2.24.3, §2.24.8), asked after the page loads, nothing kept on the device; quiet on failure, the list is then empty and complete.
export class ImmichPhotos {
	photos = $state<GlimpsePhoto[]>([]);
	nextCursor = $state<string | null>(null);
	/** `none` when there is nothing to show, `noneTogether` when two people have no photo together. */
	phase = $state<'idle' | 'loading' | 'shown' | 'none' | 'noneTogether'>('idle');
	loadingMore = $state(false);
	#asked: { contactId: string; scope: GlimpseScope } | null = null;

	/** Whether every photo there is has been loaded — or none ever will be. */
	get complete(): boolean {
		return this.phase !== 'loading' && this.nextCursor === null;
	}

	/** Asks the first page; returns the `$effect` cleanup, which drops an answer for a person or pair no longer asked about. */
	load(contactId: string, scope: GlimpseScope): () => void {
		const asked = { contactId, scope };
		this.#asked = asked;
		this.phase = 'loading';
		this.photos = [];
		this.nextCursor = null;
		void fetchGlimpse(contactId, null, scope).then((page) => {
			if (this.#asked !== asked) return;
			if (page?.state === 'photos' && page.photos.length > 0) {
				this.photos = page.photos;
				this.nextCursor = page.nextCursor;
				this.phase = 'shown';
			} else {
				// Two people with no photo together are said so; anything else the line says.
				this.phase =
					scope !== null && 'with' in scope && page?.state === 'photos' ? 'noneTogether' : 'none';
			}
		});
		return () => {
			if (this.#asked === asked) this.#asked = null;
		};
	}

	/** The next twelve, below the ones shown. */
	async showMore(): Promise<void> {
		const asked = this.#asked;
		if (asked === null || this.nextCursor === null || this.loadingMore) return;
		this.loadingMore = true;
		const page = await fetchGlimpse(asked.contactId, this.nextCursor, asked.scope);
		this.loadingMore = false;
		if (this.#asked !== asked) return;
		if (page?.state === 'photos') {
			this.photos = withPage(this.photos, page.photos);
			this.nextCursor = page.nextCursor;
		} else {
			// Immich stopped answering between pages: what is shown stays, the button goes.
			this.nextCursor = null;
		}
	}
}
