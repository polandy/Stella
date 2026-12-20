import { foldForSearch } from '../search/fold';
import { groupBySubject, type NamedClaim, type SubjectGroup } from './grouping';

// Nothing is dropped, everything is folded: the engine has no cap, the screen stays finite (docs/dev/04 ADR-010).

/** Measured: 25 came to 9.3 phone screens, 10 is a list somebody finishes. */
export const PEOPLE_PER_PAGE = 10;

/** Claims rendered per person before the rest is folded behind a link to their page. */
export const CLAIMS_PER_GROUP = 5;

/** Declined claims per page once the log has outgrown its inline drawer. */
export const DECLINED_PER_PAGE = 20;

/** Above this many, the declined log stops being a drawer in the list and becomes its own page. */
export const DECLINED_INLINE_MAX = 10;

/** Past the threshold the declined log moves to its own address. */
export const declinedFitsInline = (count: number): boolean => count <= DECLINED_INLINE_MAX;

/** Ids are ULIDs and never contain this, so keys stay unambiguous and the cursor travels unencoded. */
const KEY_SEPARATOR = '|';

/** Where a page starts: `after` the last key of the previous page, `before` the first of the next; a key, not an offset, as answered rows leave the list. */
export interface Cursor {
	after?: string | null;
	before?: string | null;
}

/** One page of an ordered list, with the totals of the list it was cut from. */
export interface Page<T> {
	items: T[];
	/** Rows in the whole list, not on this page. */
	total: number;
	/** 1-based position of the first row shown, or 0 when there is nothing to show. */
	from: number;
	/** 1-based position of the last row shown, or 0 when there is nothing to show. */
	to: number;
	/** Pass as `after` for the following page; null on the last one. */
	nextCursor: string | null;
	/** Pass as `before` for the preceding page; null on the first one. */
	previousCursor: string | null;
}

/** One page of `items`, pre-sorted by `keyOf` with the same `<`; a stale cursor lands on the last page, never an empty one. */
export function pageOf<T>(
	items: readonly T[],
	keyOf: (item: T) => string,
	size: number,
	cursor: Cursor = {}
): Page<T> {
	const total = items.length;
	let start = 0;
	if (cursor.after) {
		const after = cursor.after;
		const found = items.findIndex((item) => keyOf(item) > after);
		start = found < 0 ? Math.max(0, total - size) : found;
	} else if (cursor.before) {
		const before = cursor.before;
		const found = items.findIndex((item) => keyOf(item) >= before);
		start = Math.max(0, (found < 0 ? total : found) - size);
	}

	const page = items.slice(start, start + size);
	const end = start + page.length;
	return {
		items: page,
		total,
		from: page.length === 0 ? 0 : start + 1,
		to: end,
		nextCursor: end < total && page.length > 0 ? keyOf(page[page.length - 1]!) : null,
		previousCursor: start > 0 && page.length > 0 ? keyOf(page[0]!) : null
	};
}

/** A subject's claims, cut to what is rendered, with the number the rules actually found. */
export interface FoldedGroup<T extends NamedClaim> extends SubjectGroup<T> {
	/** Claims about this person in total — always the full count, never the rendered one. */
	totalSuggestions: number;
}

/** Folds a group to `limit` rendered claims, keeping the count. */
export function foldGroup<T extends NamedClaim>(
	group: SubjectGroup<T>,
	limit: number = CLAIMS_PER_GROUP
): FoldedGroup<T> {
	return {
		...group,
		suggestions: group.suggestions.slice(0, limit),
		totalSuggestions: group.suggestions.length
	};
}

/** The key a group is ordered and paged by: display name first, id to break every tie. */
export const subjectKey = (group: SubjectGroup<NamedClaim>): string =>
	`${group.subjectName}${KEY_SEPARATOR}${group.subjectId}`;

/** Groups claims by subject in the total order paging depends on. */
export function orderedGroups<T extends NamedClaim>(claims: readonly T[]): SubjectGroup<T>[] {
	return groupBySubject(claims).sort((a, b) => {
		const left = subjectKey(a);
		const right = subjectKey(b);
		return left < right ? -1 : left > right ? 1 : 0;
	});
}

/** One page of a review: the groups to render, and the totals that describe the household. */
export interface ReviewPage<T extends NamedClaim> extends Omit<
	Page<FoldedGroup<T>>,
	'items' | 'total'
> {
	groups: FoldedGroup<T>[];
	/** People with at least one open claim, household-wide. Never this page's count. */
	people: number;
	/** Open claims household-wide, counted before anything was folded or sliced. */
	openClaims: number;
	/** People the current search matches — what the pager's range is measured against. */
	matched: number;
}

/** The household review cut to one page; totals are taken before the slice, only `matched` and the range follow the search. */
export function reviewPage<T extends NamedClaim>(
	claims: readonly T[],
	cursor: Cursor = {},
	options: { query?: string } = {}
): ReviewPage<T> {
	const all = orderedGroups(claims);
	const query = foldForSearch(options.query?.trim() ?? '');
	const matching = query
		? all.filter((group) => foldForSearch(group.subjectName).includes(query))
		: all;

	const page = pageOf(matching, subjectKey, PEOPLE_PER_PAGE, cursor);
	return {
		groups: page.items.map((group) => foldGroup(group)),
		people: all.length,
		openClaims: claims.length,
		matched: page.total,
		from: page.from,
		to: page.to,
		nextCursor: page.nextCursor,
		previousCursor: page.previousCursor
	};
}

/** A claim the household has answered with a *no*, as the log lists it. */
export interface DeclinedClaim extends NamedClaim {
	dismissed: { at: number; by: string } | null;
}

/** Fixed width so a shorter number never sorts before a longer one. */
const TIMESTAMP_WIDTH = 16;

/** The declined log's key: inverted timestamp (newest first under `<`), then the pair as a tie-break. */
export function declinedKey(claim: DeclinedClaim): string {
	const at = claim.dismissed?.at ?? 0;
	const newestFirst = String(Number.MAX_SAFE_INTEGER - at).padStart(TIMESTAMP_WIDTH, '0');
	return [newestFirst, claim.relation, claim.fromId, claim.toId].join(KEY_SEPARATOR);
}

/** The declined log in the order it is read and paged: the most recent answer first. */
export function orderedDeclined<T extends DeclinedClaim>(claims: readonly T[]): T[] {
	return [...claims].sort((a, b) => {
		const left = declinedKey(a);
		const right = declinedKey(b);
		return left < right ? -1 : left > right ? 1 : 0;
	});
}
