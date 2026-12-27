import type { Remover, Viewer } from '../access/visibility';
import type { CommandActor } from '../domain/commands/dispatch';

/** Who reads and writes on a command's behalf. */
export function viewerOf(actor: Pick<CommandActor, 'userId' | 'householdId'>): Viewer {
	return { id: actor.userId, householdId: actor.householdId };
}

/** Who removes: an admin only where the edge says so. */
export const removerOf = (actor: CommandActor): Remover => ({
	...viewerOf(actor),
	isAdmin: actor.isAdmin === true
});
