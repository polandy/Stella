// The sheet closes over a stream the moment may be anywhere in, so a toast's *Show* jumps to it via `#`, its row flashing once.

/** The element id of a moment's row in a stream, for the journal entry it landed in. */
export function savedMomentAnchor(entryId: string): string {
	return `moment-${entryId}`;
}
