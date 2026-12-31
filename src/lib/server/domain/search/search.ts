import type { GiftState } from '../../../gifts/gifts';
import { foundByFormerName } from '../../../people/former-name';
import { foundByJob } from '../../../people/job';
import { foundText, type FoundText } from '../../../people/found-text';
import { matchedByName, nameFirst } from '../../../people/name-first';
import { foldForSearch } from '../../../search/fold';
import type { Viewer, Visibility } from '../../access/visibility';
import { searchedTag, toFtsQuery } from './query';

// Global search (docs/dev/02 §2.9): the port applies the visibility scoping; a query that is one `#tag` finds only the moments carrying it (docs/dev/02 §2.20.2).

export interface ContactHit {
	id: string;
	displayName: string;
	description: string | null;
	/** So a result shows the person's face rather than their initials (docs/dev/02 §2.9). */
	avatarPhotoId: string | null;
	/** An earlier name, which the index matches too (docs/dev/02 §2.2). */
	formerName: string | null;
	/** What they do and where, which the index matches too and the row shows (docs/dev/02 §2.2). */
	jobTitle: string | null;
	company: string | null;
}

/** A hit as the index answers it: also what it matched but no row shows, which stays in here. */
export interface ContactMatch extends ContactHit {
	firstName: string | null;
	lastName: string | null;
	nickname: string | null;
	howWeMet: string | null;
	metPlace: string | null;
}

/** A person found, the former name that matched if it was that, and whether only their job explains the match (docs/dev/02 §2.9). */
export interface FoundContact extends ContactHit {
	formerly: string | null;
	foundByJob: boolean;
	/** Whether a name explains the match (docs/dev/02 §2.9). */
	byName: boolean;
	/** The detail-field snippet that explains the match, or null (docs/dev/02 §2.9). */
	foundText: FoundText | null;
}

export interface NoteHit {
	noteId: string;
	title: string | null;
	/** As stored, mention tokens and all — the page cuts the snippet and names the people. */
	body: string;
	/** A private one's snippet stays blurred on its author's screen (docs/dev/02 §2.10.1). */
	visibility: Visibility;
	contactId: string;
	contactName: string;
}

/** A gift found by its title or note, with the person it is for (docs/dev/02 §2.25.5). */
export interface GiftHit {
	giftId: string;
	title: string;
	state: GiftState;
	/** ISO YYYY-MM-DD; null while an idea. */
	givenOn: string | null;
	/** A private one carries the Private mark in the result list. */
	visibility: Visibility;
	/** A surprise: shared, but kept from the member it is for. */
	hiddenFromPerson: boolean;
	contactId: string;
	contactName: string;
}

/** A moment found by its words or its tag, with the person it is on (docs/dev/02 §2.20.2). */
export interface MomentHit {
	entryId: string;
	title: string | null;
	/** As stored, as a note's is. */
	body: string;
	/** A private one's snippet stays blurred on its author's screen, as a note's does. */
	visibility: Visibility;
	/** ISO YYYY-MM-DD. */
	entryDate: string;
	contactId: string;
	contactName: string;
	/** The further people it is about that the viewer sees (docs/dev/02 §2.20.3). */
	otherNames: string[];
}

/** A to-do found by its title, open or done, with the person it is about (docs/dev/02 §2.26). */
export interface TodoHit {
	todoId: string;
	title: string;
	/** Ticked — the result's *done* mark. */
	done: boolean;
	/** ISO YYYY-MM-DD, the household's day it was ticked; null while open, and on one ticked before the day was kept. */
	doneOn: string | null;
	visibility: Visibility;
	contactId: string;
	contactName: string;
}

/** An outing idea found by its title, note or link, open or done, with its person (docs/dev/02 §2.27.10). */
export interface PlanHit {
	planId: string;
	title: string;
	/** Ticked — the result's *done* mark. */
	done: boolean;
	/** ISO YYYY-MM-DD, the household's day it was ticked; null while open. */
	doneOn: string | null;
	visibility: Visibility;
	/** A surprise: shared, but kept from the member it is with. */
	hiddenFromPerson: boolean;
	contactId: string;
	contactName: string;
}

/** A stock item found by its title, note or description (docs/dev/02 §2.25.17), with what is left of it. */
export interface StockHit {
	stockItemId: string;
	title: string;
	/** Pieces nobody the viewer sees has been given yet. */
	free: number;
	storedAt: string | null;
	description: string | null;
	ageFrom: number | null;
	ageTo: number | null;
	visibility: Visibility;
}

export interface SearchResults {
	contacts: FoundContact[];
	notes: NoteHit[];
	gifts: GiftHit[];
	moments: MomentHit[];
	todos: TodoHit[];
	plans: PlanHit[];
	stock: StockHit[];
	/** The tag key when the query was one `#tag`: then only the moments carrying it are found. */
	tag: string | null;
}

export interface SearchRepository {
	/** Everyone matching, unlimited: which of them come first is decided here, not by the index. */
	searchContacts(viewer: Viewer, ftsQuery: string): Promise<ContactMatch[]>;
	searchNotes(viewer: Viewer, ftsQuery: string, limit: number): Promise<NoteHit[]>;
	searchGifts(viewer: Viewer, ftsQuery: string, limit: number): Promise<GiftHit[]>;
	searchMoments(viewer: Viewer, ftsQuery: string, limit: number): Promise<MomentHit[]>;
	/** Open ones first, then by rank. */
	searchTodos(viewer: Viewer, ftsQuery: string, limit: number): Promise<TodoHit[]>;
	/** Open ones first, then by rank. */
	searchPlans(viewer: Viewer, ftsQuery: string, limit: number): Promise<PlanHit[]>;
	/** Those with something free first, then by rank. */
	searchStock(viewer: Viewer, ftsQuery: string, limit: number): Promise<StockHit[]>;
	/** The moments carrying the tag of this key — matched by the tag, not the word. */
	searchMomentsByTag(viewer: Viewer, tagKey: string, limit: number): Promise<MomentHit[]>;
}

export interface SearchDeps {
	search: SearchRepository;
}

const RESULT_LIMIT = 20;

export const NOTHING_FOUND: SearchResults = {
	contacts: [],
	notes: [],
	gifts: [],
	moments: [],
	todos: [],
	plans: [],
	stock: [],
	tag: null
};

/** By name first, equals from A to Z; cut only then, so no name falls behind a page of descriptions. */
function ranked(matches: readonly ContactMatch[], input: string): ContactMatch[] {
	const byAlphabet = matches
		.map((match) => ({ match, key: foldForSearch(match.displayName) }))
		.sort((a, b) => a.key.localeCompare(b.key))
		.map(({ match }) => match);
	return nameFirst(byAlphabet, input).slice(0, RESULT_LIMIT);
}

export async function search(
	deps: SearchDeps,
	viewer: Viewer,
	input: string
): Promise<SearchResults> {
	const tag = searchedTag(input);
	if (tag !== null) {
		const moments = await deps.search.searchMomentsByTag(viewer, tag, RESULT_LIMIT);
		return { ...NOTHING_FOUND, moments, tag };
	}
	const ftsQuery = toFtsQuery(input);
	if (ftsQuery === '') return NOTHING_FOUND;

	const [contacts, notes, gifts, moments, todos, plans, stock] = await Promise.all([
		deps.search.searchContacts(viewer, ftsQuery),
		deps.search.searchNotes(viewer, ftsQuery, RESULT_LIMIT),
		deps.search.searchGifts(viewer, ftsQuery, RESULT_LIMIT),
		deps.search.searchMoments(viewer, ftsQuery, RESULT_LIMIT),
		deps.search.searchTodos(viewer, ftsQuery, RESULT_LIMIT),
		deps.search.searchPlans(viewer, ftsQuery, RESULT_LIMIT),
		deps.search.searchStock(viewer, ftsQuery, RESULT_LIMIT)
	]);
	return {
		// Listed one by one: a spread would hand on fields no row shows.
		contacts: ranked(contacts, input).map((hit) => ({
			id: hit.id,
			displayName: hit.displayName,
			description: hit.description,
			avatarPhotoId: hit.avatarPhotoId,
			formerName: hit.formerName,
			jobTitle: hit.jobTitle,
			company: hit.company,
			byName: matchedByName(hit, input),
			foundText: foundText(hit, input),
			formerly: foundByFormerName(hit, input),
			foundByJob: foundByJob(hit, input)
		})),
		notes,
		gifts,
		moments,
		todos,
		plans,
		stock,
		tag: null
	};
}
