import type { IdGenerator } from '../../id';

/** Hands out `first` in order, then `id-<n>` for the n-th id, so a test names the ids it asserts on. */
export function sequentialIds(...first: string[]): IdGenerator {
	let handedOut = 0;
	return { next: () => first[handedOut++] ?? `id-${handedOut}` };
}
