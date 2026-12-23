import { SvelteSet } from 'svelte/reactivity';
import { isRunOpen, toggleRun } from './runs.js';

/** The unfolded runs as one history entry keeps them. */
export interface LeftRuns {
	document: number;
	/** The rows of the unfolded runs. */
	ids: string[];
}

/** Which of Home's runs are unfolded: kept across *Back*, lost on reload (docs/dev/02 §2.22.2). */
export class OpenRuns {
	#ids = new SvelteSet<string>();

	has = (run: Parameters<typeof isRunOpen>[0]): boolean => isRunOpen(run, this.#ids);

	toggle = (run: Parameters<typeof isRunOpen>[0]): void => toggleRun(run, this.#ids);

	capture = (): LeftRuns => ({ document: performance.timeOrigin, ids: [...this.#ids] });

	restore = (left: LeftRuns | undefined): void => {
		// A snapshot also survives a reload; its document tells the two apart.
		// An entry written before runs were kept has none.
		if (left?.document !== performance.timeOrigin) return;
		this.#ids.clear();
		for (const id of left.ids) this.#ids.add(id);
	};
}
