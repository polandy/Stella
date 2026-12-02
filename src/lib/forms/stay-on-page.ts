import type { SubmitFunction } from '$app/forms';

type Shape = Record<string, unknown> | undefined;

/** As SvelteKit 2 did: Kit 3 navigates to the action's URL, dropping the query (`?check`) or leaving the route; a redirect is still followed. */
export function stayOnPage<Success extends Shape, Failure extends Shape>(
	submit?: SubmitFunction<Success, Failure>
): SubmitFunction<Success, Failure> {
	return async (input) => {
		const after = await submit?.(input);
		return (opts) => {
			const update: typeof opts.update = (options) => opts.update({ navigate: false, ...options });
			return after ? after({ ...opts, update }) : update();
		};
	};
}
