// One form at a time at the top of the Activity card; the other folds away, its text kept by its owner.

import type { MomentCapturePayload } from '../commands/commands';

/** What is typed in the moment composer, kept while it is folded away or offered back. */
export type MomentDraft = Pick<
	MomentCapturePayload,
	'body' | 'visibility' | 'newPeople' | 'anchorId' | 'subjectIds' | 'planId'
> & {
	/** The day to start from instead of today: the day an outing idea was done. */
	entryDate?: string;
};

/** The forms that can open at the top of the Activity card. */
export type StoryForm = 'moment' | 'log';

export function withMomentAsked(current: StoryForm | null): { open: StoryForm; opened: boolean } {
	return { open: 'moment', opened: current !== 'moment' };
}

export function withLogAsked(current: StoryForm | null, wantOpen: boolean): StoryForm | null {
	if (wantOpen) return 'log';
	return current === 'log' ? null : current;
}

/** A cancelled draft worth offering back with *Undo*: one with words in it. */
export function draftWorthUndo<D extends { body: string }>(draft: D | null): D | null {
	return draft && draft.body.trim() ? draft : null;
}
