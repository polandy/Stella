// Clock port, injected wherever logic needs the time (docs/dev/08 §8.3); production wires `systemClock`, tests a fake.

export interface Clock {
	/** Unix epoch milliseconds. */
	now(): number;
}

export const systemClock: Clock = {
	now: () => Date.now()
};
