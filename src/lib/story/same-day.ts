// A new moment joins the one its author already has for that day, audience and people (docs/dev/02 §2.20).

/** One of the reader's own moments about the journal's person alone. */
export interface OwnMoment {
	id: string;
	/** The day it is about, `YYYY-MM-DD`. */
	day: string;
	visibility: 'shared' | 'private';
}

/** The moment a new one written `at` that day and audience is added to, or null. */
export function joinedMoment(
	own: readonly OwnMoment[],
	at: Pick<OwnMoment, 'day' | 'visibility'>
): OwnMoment | null {
	return own.find((m) => m.day === at.day && m.visibility === at.visibility) ?? null;
}
