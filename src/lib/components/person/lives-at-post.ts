import type { ActionResult } from '$app/forms';
import { announceSessionEnded, answersSignedOut } from '../../forms/session-ended';
import { ACTION_HEADER } from '#lib/undo/submit-action.js';

// Moves the people just created into the offered address (docs/dev/02 §2.4) through the *Also lives here …* action; only says whether it went through.
export async function postLivesAt(
	contactId: string,
	address: string,
	withIds: readonly string[],
	read: (body: string) => ActionResult
): Promise<boolean> {
	const body = new FormData();
	body.set('address', address);
	for (const id of withIds) body.append('withIds', id);
	body.set('decided', 'true');
	try {
		const response = await fetch(`/contacts/${contactId}?/shareAddress`, {
			method: 'POST',
			body,
			headers: { [ACTION_HEADER]: 'true' }
		});
		const result = read(await response.text());
		if (answersSignedOut(result)) {
			announceSessionEnded();
			return false;
		}
		// The action answers a share with the way back to the page.
		return result.type === 'redirect' || result.type === 'success';
	} catch {
		return false;
	}
}
