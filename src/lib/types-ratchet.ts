export type Counts = Record<string, number>;

export type RatchetResult = {
	regressions: string[];
	stale: string[];
};

const errorLine = /^\d+ ERROR "([^"]+)" /;

// Counts the errors of `svelte-check --output machine` per file.
export function countErrors(machineOutput: string): Counts {
	const counts: Counts = {};
	for (const line of machineOutput.split('\n')) {
		const file = errorLine.exec(line)?.[1];
		if (file !== undefined) counts[file] = (counts[file] ?? 0) + 1;
	}
	return counts;
}

// The baseline only shrinks: more errors than recorded is a regression, fewer a stale entry.
export function compareToBaseline(baseline: Counts, current: Counts): RatchetResult {
	const regressions: string[] = [];
	const stale: string[] = [];
	for (const file of [...new Set([...Object.keys(baseline), ...Object.keys(current)])].sort()) {
		const recorded = baseline[file] ?? 0;
		const now = current[file] ?? 0;
		if (now > recorded) regressions.push(`${file}: ${now} errors, baseline ${recorded}`);
		if (now < recorded) stale.push(`${file}: ${now} errors, baseline ${recorded}`);
	}
	return { regressions, stale };
}
