import {
	relationshipPair,
	type Endpoints,
	type RelationshipPair
} from '../../../relationships/endpoints';

// New link ends come from `relationshipPair`: repointing one column would leave a symmetric link unsorted and missed by the unique index.

/** The stored ends of `link` once its merged end is the survivor, or null for a link between the two. */
export function linkAfterMerge(
	link: Endpoints,
	{ keepId, mergedId }: { keepId: string; mergedId: string },
	symmetric: boolean
): RelationshipPair | null {
	const { fromContactId: from, toContactId: to } = link;
	if (from !== mergedId && to !== mergedId) {
		throw new Error('A merge only moves the links of the record merged away.');
	}
	const moved = (id: string) => (id === mergedId ? keepId : id);
	if (moved(from) === moved(to)) return null;
	return relationshipPair(moved(from), moved(to), symmetric);
}
