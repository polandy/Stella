// A shared text names only people the whole household sees, or it leaks a private person; a private one anyone its author sees. Not under `server/` so picker and resolver share it.

/** Audience of the text being written. */
export type MentionAudience = 'shared' | 'private';

/** Narrows people to the ones a text of this audience may name. */
export function allowedForAudience<T extends { visibility: MentionAudience }>(
	people: readonly T[],
	visibility: MentionAudience
): T[] {
	return visibility === 'shared' ? people.filter((p) => p.visibility === 'shared') : [...people];
}
