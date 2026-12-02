// The sheet closes over a stream the moment may be anywhere in, so a toast's *Show* jumps to it via `#`, its row flashing once.

/** How long *Moment saved · Show* stands: a pointer, not an undo, so shorter than one window. */
export const SAVED_NOTICE_MS = 5000;

/** The element id of a moment's row in a stream, for the journal entry it landed in. */
export function savedMomentAnchor(entryId: string): string {
	return `moment-${entryId}`;
}
