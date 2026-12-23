import { SvelteSet } from 'svelte/reactivity';

/** The unfolded runs as one history entry keeps them. */
export interface LeftRuns {
	document: number;
	ids: string[];
}

/** Which of Home's runs are unfolded: kept across *Back*, lost on reload (docs/dev/02 §2.22.2). */
export class OpenRuns {
	#ids = new SvelteSet<string>();

	has = (id: string): boolean => this.#ids.has(id);

	toggle = (id: string): void => {
		if (!this.#ids.delete(id)) this.#ids.add(id);
	};

	capture = (): LeftRuns => ({ document: performance.timeOrigin, ids: [...this.#ids] });

	restore = (left: LeftRuns | undefined): void => {
		// A snapshot also survives a reload; its document tells the two apart.
		// An entry written before runs were kept has none.
		if (left?.document !== performance.timeOrigin) return;
		this.#ids.clear();
		for (const id of left.ids) this.#ids.add(id);
	};
}
