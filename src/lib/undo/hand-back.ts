// What was put away goes back to the page that can show it, wherever the reader is by then (docs/dev/02 §2.20).

/** Shows what is given back; false when this page cannot show it as it stands. */
type Take<T> = (value: T) => boolean;

export class HandBack<T> {
	readonly #places = new Map<string, Take<T>>();

	/** `take` shows what is given back to `key` while its page is on screen; returns how it stops. */
	place(key: string, take: Take<T>): () => void {
		this.#places.set(key, take);
		return () => {
			if (this.#places.get(key) === take) this.#places.delete(key);
		};
	}

	/** Gives `value` to `key`, by way of `open` when its page is not on screen; false when nobody took it. */
	async give(key: string, value: T, open: () => Promise<void>): Promise<boolean> {
		if (this.#places.get(key)?.(value)) return true;
		await open();
		return this.#places.get(key)?.(value) ?? false;
	}
}
