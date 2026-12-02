import type { MomentDraft } from '../people/story-forms';

/** What of a done idea the moment told of it starts from. */
export interface DoneIdea {
	id: string;
	title: string;
	visibility: 'shared' | 'private';
	hiddenFromPerson: boolean;
	doneOn: string | null;
}

/** A surprise starts private, as a shared moment would tell the member it was kept from; the writer may share it (docs/dev/02 §2.27.8). */
export function momentDraftOf(idea: DoneIdea, today: string): MomentDraft {
	return {
		body: idea.title,
		visibility: idea.visibility === 'private' || idea.hiddenFromPerson ? 'private' : 'shared',
		newPeople: [],
		subjectIds: [],
		planId: idea.id,
		entryDate: idea.doneOn ?? today
	};
}
