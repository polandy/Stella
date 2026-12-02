import { tagKey } from '../hashtags/hashtags';

// Pure, so the domain and Home's chips and `load` share one set of kinds and one query spelling.

/** Every kind of item the stream carries, in the order a tie on time reads them. */
export const STREAM_KINDS = [
	'moment',
	'interaction',
	'relationship',
	'person',
	'circlePhoto',
	'notice'
] as const;

/** One of `STREAM_KINDS`. */
export type StreamKind = (typeof STREAM_KINDS)[number];

/** What the viewer narrowed the stream to; `null` means "not narrowed on this axis". */
export interface StreamFilter {
	kind: StreamKind | null;
	/** The household member who did it — the item's actor. */
	memberId: string | null;
	/** Tags a moment must all carry, in order chosen; only ever non-empty with `kind: 'moment'`. */
	tags: readonly string[];
}

/** The whole stream. */
export const NO_FILTER: StreamFilter = { kind: null, memberId: null, tags: [] };

/** Query parameter carrying the kind: `?kind=moment`. */
const KIND_PARAM = 'kind';

/** Query parameter carrying the member: `?by=<user id>`. */
const MEMBER_PARAM = 'by';

/** Query parameter carrying a tag's key, once per tag: `?tag=walk&tag=lake`. */
const TAG_PARAM = 'tag';

/** Home, where the stream lives. */
const HOME = '/';

function isStreamKind(value: string | null): value is StreamKind {
	return (STREAM_KINDS as readonly (string | null)[]).includes(value);
}

/** Unknown kinds and members outside `memberIds` are dropped, so a link cannot reach outside the household; tags narrow to moments and drop beside another kind. */
export function parseStreamFilter(
	params: URLSearchParams,
	memberIds: readonly string[]
): StreamFilter {
	const rawKind = params.get(KIND_PARAM);
	const kind = isStreamKind(rawKind) ? rawKind : null;
	const memberId = params.get(MEMBER_PARAM);
	const keys = params
		.getAll(TAG_PARAM)
		.map((raw) => raw.trim().replace(/^#/, ''))
		.filter((raw) => raw !== '')
		.map(tagKey);
	const tags = kind === null || kind === 'moment' ? [...new Set(keys)] : [];
	return {
		kind: tags.length ? 'moment' : kind,
		memberId: memberId !== null && memberIds.includes(memberId) ? memberId : null,
		tags
	};
}

/** The link to Home narrowed to `filter`; the whole stream is Home itself. */
export function streamFilterHref(filter: StreamFilter): string {
	const params = new URLSearchParams();
	if (filter.kind) params.set(KIND_PARAM, filter.kind);
	if (filter.memberId) params.set(MEMBER_PARAM, filter.memberId);
	if (filter.kind === 'moment') for (const tag of filter.tags) params.append(TAG_PARAM, tag);
	const query = params.toString();
	return query ? `${HOME}?${query}` : HOME;
}

/** Whether `filter` narrows the stream at all — the empty state differs when it does. */
export function isNarrowed(filter: StreamFilter): boolean {
	return filter.kind !== null || filter.memberId !== null || filter.tags.length > 0;
}

/** An unchosen tag joins the others and narrows to moments; a chosen one is removed and moments stay; the member filter is kept. */
export function toggleTag(filter: StreamFilter, tag: string): StreamFilter {
	return filter.tags.includes(tag)
		? { ...filter, tags: filter.tags.filter((chosen) => chosen !== tag) }
		: { ...filter, kind: 'moment', tags: [...filter.tags, tag] };
}

/** Every tag taken off; the moments stay. */
export function withoutTags(filter: StreamFilter): StreamFilter {
	return { ...filter, tags: [] };
}

/** Home narrowed to `kind`: a kind other than moments has no tags, so it takes them off. */
export function withKind(filter: StreamFilter, kind: StreamKind | null): StreamFilter {
	return { ...filter, kind, tags: kind === 'moment' ? filter.tags : [] };
}

/** Fewest members for which "who did it" is a choice rather than a single chip. */
const MEMBERS_WORTH_A_CHOICE = 2;

/** Whether the "who" row earns its place: a household of one has nobody to tell apart. */
export function offersMemberChoice(members: readonly unknown[]): boolean {
	return members.length >= MEMBERS_WORTH_A_CHOICE;
}
