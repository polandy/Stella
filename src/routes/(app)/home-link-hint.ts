// Apart from `home-view.ts`, which the browser imports too.

import type { Viewer } from '#lib/server/access/visibility.js';
import type { KinshipGraphReads } from '#lib/server/domain/relationships/suggestion-review.js';
import { firstWithoutTie } from '#lib/server/domain/relationships/tie-between.js';
import type { NamedPeople, OnList } from './home-view';

/** The hint only names people the viewer may see and who are not linked since; anything else is silently dropped. */
export async function linkSuggestionAmong(
	kinship: KinshipGraphReads,
	viewer: Viewer,
	named: NamedPeople,
	onList: readonly OnList[]
) {
	const nameOnList = new Map(onList.map((c) => [c.id, c.displayName]));
	const [a, b] = named.pair;
	const [nameA, nameB] = [nameOnList.get(a), nameOnList.get(b)];
	if (!nameA || !nameB) return null;
	if (!(await firstWithoutTie(kinship, viewer, a, [b]))) return null;
	return { a: { id: a, name: nameA }, b: { id: b, name: nameB } };
}
