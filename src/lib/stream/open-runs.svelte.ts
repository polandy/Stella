import { SvelteMap } from 'svelte/reactivity';
import { isRunOpen, toggleRun } from './runs.js';

/** The unfolded runs as one history entry keeps them. */
export interface LeftRuns {
	document: number;
	/** The rows of the unfolded runs, each with its run's id. */
	rows: [string, string][];
}

/** Which of Home's runs are unfolded: kept across *Back*, lost on reload (docs/dev/02 §2.22.2). */
export class OpenRuns {
	#rows = new SvelteMap<string, string>();

	has = (run: Parameters<typeof isRunOpen>[0]): boolean => isRunOpen(run, this.#rows);

	toggle = (run: Parameters<typeof isRunOpen>[0]): void => toggleRun(run, this.#rows);

	capture = (): LeftRuns => ({ document: performance.timeOrigin, rows: [...this.#rows] });

	restore = (left: LeftRuns | undefined): void => {
		// A snapshot also survives a reload; its document tells the two apart.
		// An entry written before runs were kept has none.
		if (left?.document !== performance.timeOrigin) return;
		this.#rows.clear();
		for (const [id, run] of left.rows) this.#rows.set(id, run);
	};
}
