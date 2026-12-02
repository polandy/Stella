import type { Remover } from '../../access/visibility';
import { removalAudit } from '../activity/removal';
import type { NoteDeps } from './notes';

// Its author always, an admin when shared (docs/dev/02 §2.5, docs/dev/03 §3.7); a removal by someone else is told to the household in the delete's own transaction, an author's own is not.

/** Removes a note; whether it went, gone and untouchable answering alike, so a foreign id reveals nothing and a held removal reads as done (docs/dev/02 §2.23). */
export async function removeNote(deps: NoteDeps, remover: Remover, id: string): Promise<boolean> {
	const found = await deps.notes.findRemovableBy(remover, id);
	if (!found) return false;

	const audit = removalAudit(deps, remover, 'note', found);
	return deps.notes.deleteRemovableBy(remover, id, audit);
}
