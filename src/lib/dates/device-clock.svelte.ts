// The browser's wall clock, the one place a component reads it from (docs/dev/08 §8.2 item 10).

export const deviceClock: { now(): number } = { now: () => Date.now() };
