// The Photos card's one-tap match (docs/dev/02 §2.24.7): nothing from Immich shows offline, a linked person gets none, an ignored pair goes before the undo window closes.

/** Where the card stands. */
export interface MatchHintSituation {
	/** This instance has Immich. */
	immichOn: boolean;
	/** Stella is reachable. */
	online: boolean;
	/** The person is linked to a face already. */
	linked: boolean;
}

/** Whether the card asks the server for a suggestion at all. */
export function asksForMatchHint(situation: MatchHintSituation): boolean {
	return situation.immichOn && situation.online && !situation.linked;
}

/** The suggestion or null; `answer` is null before it arrives or with no likely face, `ignored` is *Ignore* pending or stored. */
export function shownMatchHint<Face>(
	situation: MatchHintSituation & { answer: Face | null; ignored: boolean }
): Face | null {
	if (!asksForMatchHint(situation) || situation.ignored) return null;
	return situation.answer;
}

/** The name the question asks by: *Is this Lena?* — what the household calls them. */
export function matchHintName(contact: {
	displayName: string;
	firstName: string | null;
	nickname: string | null;
}): string {
	return contact.nickname || contact.firstName || contact.displayName;
}
