import { afterNavigate } from '$app/navigation';
import { tick } from 'svelte';
import { LeftComposers, type LeftComposer } from '#lib/stream/left-composer.js';

const composers = new LeftComposers();

/** Home's composer across *Back*; call once from the page's script and pass `capture` and `restore` to its snapshot. */
export class ComposerReturn {
	/** The mounted composer, bound by the page. */
	composer: { leaving(): LeftComposer | null } | undefined = $state.raw();
	/** What the composer mounted next starts from. */
	left: LeftComposer | null = $state.raw(null);
	/** Bumped to mount the composer anew from `left`. */
	count = $state(0);
	#fromElsewhere = false;

	constructor(readonly userId: () => string) {
		// SvelteKit calls this before it restores the snapshot.
		afterNavigate(({ from, to }) => {
			this.#fromElsewhere = from?.route.id !== to?.route.id;
		});
	}

	capture = (): string | null => composers.leave(this.userId(), this.composer?.leaving() ?? null);

	restore = async (key: string | null): Promise<void> => {
		// *Back* between two states of the open page keeps its composer, whose text is newer.
		if (!this.#fromElsewhere) return;
		this.left = composers.take(this.userId(), key);
		if (!this.left) return;
		this.count++;
		await tick();
		// Only that one mount starts from it: the next draft is a new one.
		this.left = null;
	};
}
