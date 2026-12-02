import { fail, redirect } from '@sveltejs/kit';
import { requireViewer } from '#lib/server/auth/guards.js';
import {
	DECLINED_PER_PAGE,
	declinedFitsInline,
	declinedKey,
	orderedDeclined,
	pageOf,
	reviewPage,
	type FoldedGroup
} from '#lib/suggestions/paging.js';
import { segmentsOf, type Segment } from '#lib/i18n/linked.js';
import { ANSWER_ANCHOR_FIELD, withAnchor } from '#lib/relationships/answer-key.js';
import {
	RETURN_TO_FIELD,
	placeOf,
	returnedTo,
	reviewHref,
	reviewIsOpen,
	reviewLocationFrom,
	reviewQuery,
	type ReviewLocation
} from '#lib/relationships/review-url.js';
import { authorNames } from '#lib/server/domain/household/members.js';
import {
	reviewHousehold,
	type ProposedLink
} from '#lib/server/domain/relationships/suggestion-review.js';
import {
	acceptClaim,
	declineClaim,
	restoreClaim,
	type ClaimAnswerServices,
	type RefusedAnswer
} from '../../_shared/suggestion-answers';
import { translator } from '#lib/server/i18n/say.js';
import type { Translate } from '#lib/i18n/translate.js';
import type { Actions, PageServerLoad } from './$types';

// The household-wide review (docs/dev/02 §2.4.1, docs/dev/04 ADR-010), not admin-only, as any member may take a declined claim back (docs/dev/03 §3.9): totals come from `reviewPage` before the slice and describe the household, only range and `matched` follow the search; scoped to the viewer's graph, so nobody hears of a person they may not see.

/** A suggestion whose reason has stopped waiting for a language and become a said sentence. */
type SaidSuggestion = Omit<ProposedLink, 'reason'> & { reason: Segment[] };

/** What the screen reads, in every state, so they all carry the same shape. */
interface ReviewData {
	open: boolean;
	/** The declined log rather than the open list. */
	log: boolean;
	groups: FoldedGroup<SaidSuggestion>[];
	/** The declined rows to render: the whole drawer inline, or this page of the log. */
	declined: SaidSuggestion[];
	/** The log still fits inside the list; false once it has earned its own page. */
	declinedInline: boolean;
	/** Open claims across the household — never this page's count. */
	openCount: number;
	/** People carrying at least one open claim, household-wide. */
	peopleCount: number;
	/** Declined claims the household has on record, household-wide. */
	declinedCount: number;
	/** Rows the current search matches; what `from`–`to` is measured against. */
	matched: number;
	from: number;
	to: number;
	/** Where the pager's two links point, already built. */
	next: string | null;
	previous: string | null;
	query: string;
	/** This page's own query string, which every answer form carries back. */
	returnTo: string;
	/** The member behind each declined row, for the trail the log shows. */
	memberNames: Record<string, string | null>;
}

const NOTHING_CHECKED: ReviewData = {
	open: false,
	log: false,
	groups: [],
	declined: [],
	declinedInline: true,
	openCount: 0,
	peopleCount: 0,
	declinedCount: 0,
	matched: 0,
	from: 0,
	to: 0,
	next: null,
	previous: null,
	query: '',
	returnTo: '',
	memberNames: {}
};

/** The pager's two links, or null at either end of whichever list is being walked. */
const linksFor = (
	page: { nextCursor: string | null; previousCursor: string | null },
	href: (cursor: ReviewLocation) => string
) => ({
	next: page.nextCursor === null ? null : href({ after: page.nextCursor, before: null }),
	previous: page.previousCursor === null ? null : href({ before: page.previousCursor, after: null })
});

export const load: PageServerLoad = async ({ locals, url }): Promise<ReviewData> => {
	const viewer = requireViewer(locals);

	// Closed, the page costs a session lookup and nothing else: the rules run on request.
	if (!reviewIsOpen(url.searchParams)) return NOTHING_CHECKED;

	// Normalised, so the log never carries the list's search into an address nothing filters by.
	const at = placeOf(reviewLocationFrom(url.searchParams));
	const [found, nameOfAuthor] = await Promise.all([
		reviewHousehold(locals.services.relationships.suggestionReviewDeps, viewer, {
			includeDismissed: true
		}),
		authorNames(locals.services.household.memberDeps, viewer.householdId)
	]);
	// Said in the request's language here, cut into words and people, because a closure cannot cross into `data` and every name must become a link.
	const said: SaidSuggestion[] = found.map((s) => ({
		...s,
		reason: segmentsOf(s.reason(translator(locals)))
	}));
	const standing = said.filter((s) => s.dismissed === null);
	const declined = orderedDeclined(said.filter((s) => s.dismissed !== null));
	const declinedInline = declinedFitsInline(declined.length);

	// One fold is walked at a time, so both pagers read the same two cursor parameters.
	const cursor = { after: at.after, before: at.before };
	const list = reviewPage(standing, at.declined ? {} : cursor, { query: at.query ?? '' });
	const log = pageOf(declined, declinedKey, DECLINED_PER_PAGE, at.declined ? cursor : {});
	const shown = at.declined ? log.items : declinedInline ? declined : [];
	const walking = at.declined ? log : list;

	return {
		open: true,
		log: at.declined === true,
		groups: at.declined ? [] : list.groups,
		declined: shown,
		declinedInline,
		openCount: standing.length,
		peopleCount: list.people,
		declinedCount: declined.length,
		matched: at.declined ? log.total : list.matched,
		from: walking.from,
		to: walking.to,
		...linksFor(walking, (cursorValue) => reviewHref({ ...at, ...cursorValue })),
		query: at.query ?? '',
		returnTo: reviewQuery(at),
		// Only the members a declined row actually names — the log says who said no.
		memberNames: Object.fromEntries(
			shown.map((s) => [s.dismissed!.by, nameOfAuthor(s.dismissed!.by)])
		)
	};
};

// The shared answers (`suggestion-answers.ts`); the place to return to comes in the body, as a form action would drop the query string and the cursor with it.
type Answer = (
	services: ClaimAnswerServices,
	viewer: { id: string; householdId: string },
	form: FormData,
	t: Translate
) => Promise<RefusedAnswer | null>;

/** One answer, applied and then returned from — the three differ only in which one they call. */
const answering =
	(answer: Answer): Actions[string] =>
	async ({ request, locals }) => {
		const viewer = requireViewer(locals);
		const form = await request.formData();
		const refusal = await answer(locals.services, viewer, form, translator(locals));
		if (refusal) return fail(refusal.status, { error: refusal.message });
		// Only the no-JavaScript path reaches this; the anchor puts the reload beside the row.
		throw redirect(
			303,
			withAnchor(returnedTo(form.get(RETURN_TO_FIELD)), form.get(ANSWER_ANCHOR_FIELD))
		);
	};

export const actions: Actions = {
	addProposedRelationship: answering(acceptClaim),
	dismissSuggestion: answering(declineClaim),
	restoreSuggestion: answering(restoreClaim)
};
