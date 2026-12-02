// Ticked photos are numbered in tap order (docs/dev/02 §2.24.9); the sheet is `ImmichLibraryPicker.svelte`.

import type { LibraryPhoto } from './library';
import { immichMediaToken } from './media-url';

/** The most photos one pick copies: each is fetched and re-encoded in the browser, one by one. */
export const LIBRARY_PICK_LIMIT = 20;

/** The most Immich photos a new entry refers to from the composer: bounds what one command carries. */
export const SENT_IMMICH_LIMIT = 60;

/** Each pick's thumbnail token once, in order, up to `SENT_IMMICH_LIMIT` (docs/dev/04 ADR-132). */
export function pickedTokens(
	tokens: readonly string[],
	picks: readonly LibraryPhoto[]
): readonly string[] {
	const added = picks.flatMap((pick) => immichMediaToken(pick.thumbnailUrl) ?? []);
	return [...new Set([...tokens, ...added])].slice(0, SENT_IMMICH_LIMIT);
}

/** The ticks after a tap on `id`: unticked when it was ticked, else ticked last while there is room. */
export function toggledTick(ticked: readonly string[], id: string): readonly string[] {
	if (ticked.includes(id)) return ticked.filter((other) => other !== id);
	if (ticked.length >= LIBRARY_PICK_LIMIT) return ticked;
	return [...ticked, id];
}

/** The number a ticked photo shows, from 1; null when it is not ticked. */
export function tickNumber(ticked: readonly string[], id: string): number | null {
	const at = ticked.indexOf(id);
	return at === -1 ? null : at + 1;
}

/** The ticked photos for the tray, each with its number; a tick whose photo was never seen is left out. */
export function tickTray(
	ticked: readonly string[],
	seen: ReadonlyMap<string, LibraryPhoto>
): { number: number; photo: LibraryPhoto }[] {
	return ticked.flatMap((id, at) => {
		const photo = seen.get(id);
		return photo ? [{ number: at + 1, photo }] : [];
	});
}

/** A day, a search, or a page of a month or album from `cursor` (null for the first). */
export type LibraryQuery =
	| { day: string }
	| { query: string }
	| { month: string; cursor: string | null }
	| { album: string; cursor: string | null };

export function libraryQueryUrl(asked: LibraryQuery): string {
	if ('day' in asked) return `/immich/library?${new URLSearchParams({ day: asked.day })}`;
	if ('query' in asked) return `/immich/library?${new URLSearchParams({ q: asked.query })}`;
	const { cursor, ...source } = asked;
	const params = new URLSearchParams({ ...source, ...(cursor === null ? {} : { cursor }) });
	return `/immich/library?${params}`;
}
