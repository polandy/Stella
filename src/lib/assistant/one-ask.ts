// *Sort it out* asks once at a time; a cancelled or replaced request's late answer is nobody's (docs/dev/02 §2.28.1).

/** One request in flight at most, cancellable, its answer handed on only while it is still awaited. */
export class OneAsk {
	#current: AbortController | null = null;

	/** Whether a request is in flight. */
	get busy(): boolean {
		return this.#current !== null;
	}

	/**
	 * Starts `post` unless one is in flight (then `null`). The promise yields the answer, or
	 * `undefined` once the request was cancelled before it answered.
	 */
	ask<T>(post: (signal: AbortSignal) => Promise<T>): Promise<T | undefined> | null {
		if (this.#current) return null;
		const asking = new AbortController();
		this.#current = asking;
		return post(asking.signal).then((answer) => {
			if (this.#current !== asking) return undefined;
			this.#current = null;
			return answer;
		});
	}

	/** Aborts the request in flight, if any; its answer is dropped. */
	cancel(): void {
		this.#current?.abort();
		this.#current = null;
	}
}
