import { mentionsOtherThan } from '../../../mentions/mentions';
import type { Visibility } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { UnitOfWork } from '../unit-of-work';
import type { ContactDirectoryReads } from '../contacts/directory';
import { resolveForAudience } from '../mentions/resolve-for-audience';
import { EmptyNoteError, orNull, setNoteMentions, type NoteRepository } from './notes';

// Mentions resolve against the audience after the edit, so an edit never widens access; edits are not in the activity feed (docs/dev/02 §2.11), and triggers keep the search row in step.

export interface EditNoteDeps {
	notes: Pick<NoteRepository, 'findOwn' | 'updateOwn' | 'replaceMentions'>;
	clock: Clock;
	uow: UnitOfWork;
	/** Whom an @-mention can name: the people the author sees. */
	directory: Pick<ContactDirectoryReads, 'listVisibleTo'>;
}

export interface EditNoteInput {
	id: string;
	title?: string | null;
	/** Markdown with typed `@Handle`s and/or canonical mention tokens. */
	body: string;
	/** Shared or private from now on; left as it is when absent. */
	visibility?: Visibility;
}

/** Rewrites a note's title, body and visibility; whether it did, gone and no-longer-editable answering alike so a foreign id reveals nothing. */
export function editNote(
	deps: EditNoteDeps,
	author: { userId: string; householdId: string },
	input: EditNoteInput
): Promise<boolean> {
	return deps.uow.run(() => rewriteNote(deps, author, input));
}

async function rewriteNote(
	deps: EditNoteDeps,
	author: { userId: string; householdId: string },
	input: EditNoteInput
): Promise<boolean> {
	const body = input.body.trim();
	if (body.length === 0) throw new EmptyNoteError();

	const viewer = { id: author.userId, householdId: author.householdId };
	const found = await deps.notes.findOwn(viewer, input.id);
	if (!found) return false;

	const visibility = input.visibility ?? found.visibility;
	const resolved = resolveForAudience(await deps.directory.listVisibleTo(viewer), visibility, body);
	const written = await deps.notes.updateOwn(viewer, {
		id: input.id,
		title: orNull(input.title),
		body: resolved.body,
		visibility,
		updatedAt: deps.clock.now()
	});
	if (!written) return false;

	await setNoteMentions(deps, input.id, mentionsOtherThan(resolved.ids, [found.contactId]));
	return true;
}
