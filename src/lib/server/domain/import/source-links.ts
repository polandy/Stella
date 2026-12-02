import type { ContactSource, StellaPerson } from '../../../import-match/card';
import type { Viewer } from '../../access/visibility';

// Answers belong to the household; one naming someone the member may not see, or someone archived, only says it is taken care of.

export type { ContactSource };

export type SourceLinkState = 'linked' | 'skipped';

/** One remembered answer, as written. */
export interface SourceLink {
	source: ContactSource;
	/** The card's key (`readContactCards`): its UID, or what stands in for one. */
	externalUid: string;
	/** The person the card is; null when it was skipped. */
	contactId: string | null;
	state: SourceLinkState;
	/** The card's name when answered, so a skipped card can be listed without its file. */
	cardName: string;
	/** The card as answered (`IncomingCard.hash`): a different hash is a changed card. */
	cardHash: string;
	answeredBy: string;
	answeredAt: number;
}

/** A remembered answer as the member may learn it. */
export type RememberedAnswer =
	| { state: 'linked'; personId: string; cardHash: string }
	/** Linked to someone the member may not browse (another's private person, or archived); who it is stays unsaid. */
	| { state: 'out-of-reach' }
	| { state: 'skipped' };

/** A card the household skipped, for *Skipped contacts* and its *Ask again*. */
export interface SkippedCard {
	source: ContactSource;
	externalUid: string;
	cardName: string;
	answeredBy: string;
	answeredAt: number;
}

/** Whom a card may be matched against. */
export interface MatchOptions {
	/** Only shared people (docs/dev/02 §2.16.3: a private person is never linked to the book). */
	sharedOnly?: boolean;
}

/** For cards that are not an uploaded file's: the source they are remembered under, and whom they may be matched with. */
export interface ReviewScope extends MatchOptions {
	source?: ContactSource;
}

/** Where the answers are kept, and the people a card may be matched against. */
export interface ContactSourceRepository {
	/** Every answer the household gave for this source, by card key. */
	answersFor(viewer: Viewer, source: ContactSource): Promise<Map<string, RememberedAnswer>>;
	/** Those the member may browse, never another's private person or someone archived; with `sharedOnly`, no private person at all. */
	matchablePeople(viewer: Viewer, options?: MatchOptions): Promise<StellaPerson[]>;
	/** The household's skipped cards, newest answer first. */
	skippedFor(viewer: Viewer): Promise<SkippedCard[]>;
	/** Forgets a skip, so the card is asked about next time; false when there was none. */
	askAgain(viewer: Viewer, source: ContactSource, externalUid: string): Promise<boolean>;
}
