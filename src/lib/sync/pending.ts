import type { SubmitFunction } from '$app/forms';
import type { PendingSink } from './pending-work';

/** Runs `work` while the sink counts it, under `label` when given. The count ends even when the work fails. */
export async function whilePending<T>(
	sink: PendingSink,
	work: () => Promise<T>,
	label?: string
): Promise<T> {
	sink.begin(label);
	try {
		return await work();
	} finally {
		sink.end(label);
	}
}

/** `use:enhance={trackPending(sink, savedEnhance(…))}`: counts until the result is applied; it always returns a callback and applies the result itself, or wrapping would stop the form updating. */
export function trackPending(sink: PendingSink, inner: SubmitFunction): SubmitFunction {
	return (input) => {
		sink.begin();
		const applyResult = inner(input);
		return async (options) => {
			try {
				const callback = await applyResult;
				if (callback) await callback(options);
				else await options.update();
			} finally {
				sink.end();
			}
		};
	};
}

/** `$effect(() => reportNavigation(sink, navigating.to))`: null means nothing on its way; the cleanup Svelte runs before the next run ends the count. */
export function reportNavigation(
	sink: PendingSink,
	destination: unknown
): (() => void) | undefined {
	if (!destination) return undefined;
	sink.begin();
	return () => sink.end();
}
