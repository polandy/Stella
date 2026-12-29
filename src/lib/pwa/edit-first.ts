import type { JsonCommand } from '../commands/commands';

/** Until a send is posted, an *Edit* on one of its items wins (docs/dev/02 §2.18.1). */
export class EditFirst {
	/** The items an *Edit* asks for right now. */
	readonly #opening = new Set<string>();
	/** What the round has taken but not posted. */
	readonly #unposted = new Set<string>();

	/** Whether a round took `id` and has not posted it. */
	isUnposted(id: string): boolean {
		return this.#unposted.has(id);
	}

	/** The round takes `batch`; called while the list is being changed. */
	took(batch: readonly JsonCommand[]): void {
		for (const { id } of batch) this.#unposted.add(id);
	}

	/** What of `batch` is posted now: all but the items being opened. */
	toPost(batch: readonly JsonCommand[]): JsonCommand[] {
		const posted = batch.filter(({ id }) => !this.#opening.has(id));
		for (const { id } of posted) this.#unposted.delete(id);
		return posted;
	}

	/** Runs `hold` for an *Edit* on `id`; `isUnposted` says, while the list is being changed, whether a round took it but has not posted it. */
	async open(id: string, hold: (isUnposted: () => boolean) => Promise<boolean>): Promise<boolean> {
		this.#opening.add(id);
		try {
			const opened = await hold(() => this.isUnposted(id));
			// Not after a failure: the item is still taken, and the next round has to post it.
			this.#unposted.delete(id);
			return opened;
		} finally {
			this.#opening.delete(id);
		}
	}
}
