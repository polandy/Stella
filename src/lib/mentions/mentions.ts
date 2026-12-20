import { foldForSearch } from '../search/fold';

// Stored as `@{contact:<id>}` so a mention survives a rename and two namesakes never mix; the edge's resolver keeps the visibility rule out of here (docs/dev/02 §2.20.1).

/** Exported because the search index cuts these tokens in SQL (`search-index.ts`); the two must not drift. */
export const MENTION_TOKEN_PREFIX = '@{contact:';

/** Colons too: an imported contact keeps its source id (`monica:contact:9`), else its mention would never read back as a token. */
const ID_CHARS = '[A-Za-z0-9_:-]+';

/** Canonical, id-based mention token as stored in an entry/note body. */
export const MENTION_TOKEN_RE = new RegExp(`@\\{contact:(${ID_CHARS})\\}`, 'g');

/** The stored form of a mention of `id` — the one place a token is written. */
export function mentionToken(id: string): string {
	return `${MENTION_TOKEN_PREFIX}${id}}`;
}

/** The handle's `@` must sit at a boundary: no letter or digit (so `anna@example.com` is not one), no `@`, no backslash (the escape). */
const TOKEN_OR_HANDLE = new RegExp(
	`(\\\\@)|@\\{contact:(${ID_CHARS})\\}|(?<![\\p{L}\\p{N}@\\\\])@(\\p{L}[\\p{L}\\p{N}]*)`,
	'gu'
);

/** Normalise a name or typed handle to a comparison key: folded as every search folds (no case, no accents), letters/numbers only. */
export function mentionKey(name: string): string {
	return foldForSearch(name).replace(/[^\p{L}\p{N}]/gu, '');
}

export interface MentionCandidate {
	id: string;
	firstName?: string | null;
	lastName?: string | null;
	displayName: string;
	/** Their photo in the picker; absent for somebody only just typed and not yet saved. */
	avatarPhotoId?: string | null;
}

/** Everyone a typed handle could mean: nobody, exactly one person, or several namesakes. */
export type HandleResolver = (handle: string) => readonly string[];

/** More than one match is a collision the caller must not settle by guessing. */
export function createHandleResolver(contacts: MentionCandidate[]): HandleResolver {
	const byKey = new Map<string, string[]>();
	const add = (raw: string, id: string) => {
		const key = mentionKey(raw);
		if (!key) return;
		const ids = byKey.get(key) ?? [];
		if (!ids.includes(id)) byKey.set(key, [...ids, id]);
	};
	for (const c of contacts) {
		// Display name too, so a nickname or a married name different from first+last still matches.
		if (c.firstName || c.lastName) add(`${c.firstName ?? ''}${c.lastName ?? ''}`, c.id);
		add(c.displayName, c.id);
	}
	return (handle: string) => byKey.get(mentionKey(handle)) ?? [];
}

/** A typed handle several people answer to, and who they are. */
export interface AmbiguousHandle {
	/** As first typed, without the `@`. */
	handle: string;
	ids: readonly string[];
}

/** Unknown and ambiguous handles stay literal; `ids` are unique in first-seen order; ambiguous handles are returned for the caller to refuse rather than drop (docs/dev/02 §2.2.3). */
export function resolveMentions(
	body: string,
	resolve: HandleResolver
): { body: string; ids: string[]; ambiguous: AmbiguousHandle[] } {
	const ids: string[] = [];
	const ambiguous: AmbiguousHandle[] = [];
	const pushId = (id: string) => {
		if (!ids.includes(id)) ids.push(id);
	};
	const out = body.replace(TOKEN_OR_HANDLE, (match, escaped, tokenId, handle) => {
		if (escaped) return match; // '\@' stays escaped and idempotent
		if (tokenId) {
			pushId(tokenId);
			return match; // already canonical
		}
		const matches = resolve(handle);
		if (matches.length === 1) {
			pushId(matches[0]);
			return mentionToken(matches[0]);
		}
		if (matches.length > 1 && !ambiguous.some((a) => mentionKey(a.handle) === mentionKey(handle))) {
			ambiguous.push({ handle, ids: matches });
		}
		return match; // unresolved handle → literal text
	});
	return { body: out, ids, ambiguous };
}

/** What the author is *trying* to name, e.g. to create only the queued people that appear in the text. */
export function extractHandles(body: string): string[] {
	const handles: string[] = [];
	for (const m of body.matchAll(TOKEN_OR_HANDLE)) {
		const handle = m[3];
		if (handle && !handles.includes(handle)) handles.push(handle);
	}
	return handles;
}

/** Unique contact ids referenced by the canonical tokens already in a body (in order). */
export function extractMentionIds(body: string): string[] {
	const ids: string[] = [];
	for (const m of body.matchAll(MENTION_TOKEN_RE)) {
		if (!ids.includes(m[1])) ids.push(m[1]);
	}
	return ids;
}

export type MentionSegment = { type: 'text'; value: string } | { type: 'mention'; id: string };

/** So a renderer builds chips without re-implementing the token grammar; canonical tokens only. */
export function segmentMentions(body: string): MentionSegment[] {
	const segments: MentionSegment[] = [];
	let last = 0;
	for (const m of body.matchAll(MENTION_TOKEN_RE)) {
		const start = m.index ?? 0;
		if (start > last) segments.push({ type: 'text', value: body.slice(last, start) });
		segments.push({ type: 'mention', id: m[1] });
		last = start + m[0].length;
	}
	if (last < body.length) segments.push({ type: 'text', value: body.slice(last) });
	return segments;
}

/** A note's own subject is not a passive reference, so that id never becomes a link (docs/dev/02 §2.20.1, §2.20.3). */
export function mentionsOtherThan(ids: readonly string[], subjectIds: readonly string[]): string[] {
	return ids.filter((id) => !subjectIds.includes(id));
}
