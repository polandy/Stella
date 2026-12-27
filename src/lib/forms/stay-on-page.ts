import type { SubmitFunction } from '$app/forms';
import { announceSessionEnded, answersSignedOut } from './session-ended';

type Shape = Record<string, unknown> | undefined;

/** As SvelteKit 2 did: Kit 3 navigates to the action's URL, dropping the query (`?check`) or leaving the route; a redirect is still followed, except to sign in. */
export function stayOnPage<Success extends Shape, Failure extends Shape>(
	submit?: SubmitFunction<Success, Failure>
): SubmitFunction<Success, Failure> {
	return async (input) => {
		const after = await submit?.(input);
		return (opts) => {
			// Following it would drop the typed text; the callback gets a failed save instead.
			if (answersSignedOut(opts.result)) {
				announceSessionEnded();
				return after?.({
					...opts,
					result: { type: 'failure', status: 401, location: opts.action.href },
					update: async () => {}
				});
			}
			const update: typeof opts.update = (options) => opts.update({ navigate: false, ...options });
			return after ? after({ ...opts, update }) : update();
		};
	};
}
