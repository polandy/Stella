import { toggleTag, withKind, type StreamFilter, type StreamKind } from './filter';

/** One axis the stream is narrowed on, in the order the sheet lists the groups. */
export type NarrowedAxis =
	| { axis: 'kind'; kind: StreamKind }
	| { axis: 'member'; memberId: string }
	| { axis: 'tag'; tag: string };

/** The pill's state. */
export interface FilterPill {
	/** How many narrowings are chosen, each tag one — the number on the pill, absent at zero. */
	count: number;
	/** Whether the pill stands out, so a narrowed stream is never read as a quiet household. */
	highlighted: boolean;
	/** What the stream is narrowed to, for the summary or chips beside the pill. */
	narrowedTo: NarrowedAxis[];
}

/** The pill for `filter`. */
export function filterPill(filter: StreamFilter): FilterPill {
	const narrowedTo: NarrowedAxis[] = [];
	if (filter.kind !== null) narrowedTo.push({ axis: 'kind', kind: filter.kind });
	if (filter.memberId !== null) narrowedTo.push({ axis: 'member', memberId: filter.memberId });
	for (const tag of filter.tags) narrowedTo.push({ axis: 'tag', tag });
	return { count: narrowedTo.length, highlighted: narrowedTo.length > 0, narrowedTo };
}

/** `filter` with that one narrowing taken off. */
export function withoutNarrowed(filter: StreamFilter, narrowed: NarrowedAxis): StreamFilter {
	if (narrowed.axis === 'kind') return withKind(filter, null);
	if (narrowed.axis === 'member') return { ...filter, memberId: null };
	return toggleTag(filter, narrowed.tag);
}
