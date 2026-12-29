import { applyAction } from '$app/forms';
import { invalidateAll } from '$app/navigation';
import type { SubmitFunction } from '$app/forms';
import { ulid } from 'ulid';
import { saveKept, type Keepable, type SaveDeps } from './kept-save'; // untested: Bun cannot load $app, and e2e drives this wiring
import { outbox } from './outbox.svelte';
import { reachability } from './reachability.svelte';

// An adding form saved as an outbox command (docs/dev/04 ADR-076): in reach it waits for applied or refused, an unanswered one stays kept, and the id makes a resend safe; incomplete fields post to the action.

// untested: Bun cannot load $app; what is done with each outcome is in kept-save.ts
const browserDeps: SaveDeps = {
	reachable: () => reachability.reachable,
	outbox,
	showFailure: (data) =>
		applyAction({ type: 'failure', status: 400, location: location.href, data }),
	async showSaved() {
		await applyAction({ type: 'success', status: 200, location: location.href });
		await invalidateAll();
	}
};

/** The form saving through the outbox; `invalid` handles fields that are not a command. */
export function keepable(keep: Keepable, invalid: SubmitFunction): SubmitFunction {
	return async (input) => {
		const command = keep.toCommand(input.formData, ulid());
		if (!command) return invalid(input);
		input.cancel();
		// untested: as above
		await saveKept(keep, command, input.formData, browserDeps);
	};
}
