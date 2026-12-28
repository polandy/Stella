// A shared text names only people the whole household sees, or it leaks a private person; a private one anyone its author sees. Not under `server/` so picker and resolver share it.

/** Audience of the text being written. */
export type MentionAudience = 'shared' | 'private';

/** Whom a field offers on `@`. */
export interface MentionablePerson {
	id: string;
	displayName: string;
	firstName: string | null;
	lastName: string | null;
	visibility: MentionAudience;
	/** What tells namesakes apart in the list (docs/dev/02 §2.2.3). */
	description?: string | null;
	metPlace?: string | null;
	metDate?: string | null;
	avatarPhotoId: string | null;
}

/** Narrows people to the ones a text of this audience may name. */
export function allowedForAudience<T extends { visibility: MentionAudience }>(
	people: readonly T[],
	visibility: MentionAudience
): T[] {
	return visibility === 'shared' ? people.filter((p) => p.visibility === 'shared') : [...people];
}
