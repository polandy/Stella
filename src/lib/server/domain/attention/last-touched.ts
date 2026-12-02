import type { Viewer } from '../../access/visibility';

// Measures what was *recorded* about a person, not contact: Stella cannot know about the call nobody logged (docs/dev/02 §2.2).

/** One person the viewer may see, with the latest day they may see anything about. */
export interface LastTouched {
	contactId: string;
	/** ISO `YYYY-MM-DD` of the most recent story item, or null when there is none. */
	lastTouchedOn: string | null;
}

/** Port: every person the viewer may see, with the latest day they may see anything about. */
export interface AttentionRepository {
	listLastTouchedVisibleTo(viewer: Viewer): Promise<LastTouched[]>;
}
