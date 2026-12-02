// With several writers a face could be taken for the author, so the actor badge shows, but only on others' rows: *You* is assumed.

import { offersMemberChoice } from './filter';

/** Whether a row carries the actor badge. */
export function showsActorBadge(item: { mine: boolean }, members: readonly unknown[]): boolean {
	return !item.mine && offersMemberChoice(members);
}
