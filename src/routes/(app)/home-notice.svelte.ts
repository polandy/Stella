import { untrack } from 'svelte';
import type { ReleaseNews } from '#lib/whatsnew/news.js';

/** Whether Home's notice after an update stands (docs/dev/09 §9.4); its news is read once, so a later load never pushes it into the page. */
export class HomeNotice {
	readonly news: readonly ReleaseNews[];
	#gone = $state(false);
	#leaving = $state(false);

	/** `held` puts it away for the rest of the visit; `failed` counts only as the page opens. */
	constructor(news: () => readonly ReleaseNews[], held: () => boolean, failed: () => boolean) {
		this.news = untrack(news);
		this.#gone = untrack(() => failed() || held());
		$effect.pre(() => {
			if (held()) this.#gone = true;
		});
	}

	get shown(): boolean {
		return this.news.length > 0 && !this.#gone;
	}

	/** Still takes room: shown, or on its way out. */
	get standing(): boolean {
		return this.shown || this.#leaving;
	}

	close = (): void => {
		this.#leaving = true;
		this.#gone = true;
	};

	/** The motion of closing has ended. */
	closed = (): void => {
		this.#leaving = false;
	};
}
