// Clock port, injected wherever logic needs the time (docs/dev/08 §8.3); production wires `systemClock`, tests a fake.

export interface Clock {
	/** Unix epoch milliseconds. */
	now(): number;
}

/** The host's clock, or one that starts at `STELLA_FIXED_NOW` (an ISO instant) and runs on from there, so the e2e suite's days do not depend on the host's (docs/dev/08 §8.4.2); a value that is no date fails loud. */
export function clockFrom(fixedNow: string | undefined): Clock {
	if (!fixedNow) return { now: () => Date.now() };
	const at = Date.parse(fixedNow);
	if (Number.isNaN(at)) {
		throw new Error(`STELLA_FIXED_NOW must be an ISO date-time, got "${fixedNow}".`);
	}
	const bootedAt = Date.now();
	return { now: () => at + (Date.now() - bootedAt) };
}

export const systemClock: Clock = clockFrom(process.env.STELLA_FIXED_NOW);
