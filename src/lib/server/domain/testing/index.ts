// Imported by `*.test.ts` only (guarded in `testing.test.ts`), so nothing here reaches the build; a fake that records calls to assert on stays in its test.

export { fixedClock, type FixedClock } from './clock';
export { sequentialIds } from './ids';
export { commandDepsWith, inMemoryReceipts } from './commands';
export {
	contactRepositoryWith,
	inMemoryContactDirectory,
	inMemoryContactNames,
	somebody,
	type FakePerson
} from './contacts';
export {
	circleRepositoryWith,
	inMemoryCircleDirectory,
	inMemoryCircleMemberships,
	inMemoryCircleNesting,
	inMemoryCircleTree,
	membership,
	someCircle,
	treeNode,
	type FakeMembership
} from './circles';
export { inMemoryTagLists, someTag, type FakeTag } from './tags';
export { inMemoryGalleryPhotos, photoRepositoryWith, someGalleryPhoto } from './photos';
export { cutRepositoryWith, someGroupPhoto } from './cuts';
export { journalRepositoryWith, someJournalEntry } from './journal';
export {
	inMemoryKinshipGraph,
	inMemoryRelationshipTies,
	relationshipRepositoryWith,
	relationshipTypeRepositoryWith,
	someTie
} from './relationships';
export { restoreTrail } from './archive';
export { passThroughUnitOfWork } from './unit-of-work';
export { unexpectedLog } from './log';
