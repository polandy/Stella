type FetchScope = { fetch: unknown };

/** A check that fails when `scope.fetch` was left replaced, after putting the original back. */
export function createFetchGuard(scope: FetchScope): () => void {
	const original = scope.fetch;
	return () => {
		if (scope.fetch === original) return;
		scope.fetch = original;
		throw new Error('this test left globalThis.fetch replaced');
	};
}
