/** `step` run until it has worked once: calls meanwhile share the run, and one that failed is tried again by the next call. */
export function pickUpOnce(step: () => Promise<void>): () => Promise<void> {
	let run: Promise<void> | null = null;
	return () => {
		run ??= step().catch((error: unknown) => {
			run = null;
			throw error;
		});
		return run;
	};
}
