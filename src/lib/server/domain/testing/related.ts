import type { RelatedReads } from '../assistant/weigh-links';
import { inMemoryCircleDirectory } from './circles';
import { inMemoryKinshipGraph, inMemoryRelationshipTies } from './relationships';

/** Nobody linked, no circle and no tag, with what a test wants different. */
export const relatedReads = (over: Partial<RelatedReads> = {}): RelatedReads => ({
	kinship: inMemoryKinshipGraph(),
	ties: inMemoryRelationshipTies(),
	types: { listTypes: async () => [] },
	circles: inMemoryCircleDirectory([]),
	memberships: { listMembersVisibleTo: async () => [] },
	tags: {
		listByHousehold: async () => [],
		listContactsByTagVisibleTo: async () => [],
		listForContactVisibleTo: async () => []
	},
	...over
});
