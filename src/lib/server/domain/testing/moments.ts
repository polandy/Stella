import type { RecordReads } from '../assistant/weigh-records';

/** Nobody has a moment, a mention or another author: what a test of other records reads. */
export const NO_MOMENTS: Pick<RecordReads, 'moments' | 'directory' | 'members'> = {
	moments: {
		journal: { listForContactVisibleTo: async () => [] },
		photos: { listJournalPhotosOfEntries: async () => [] },
		immichPhotos: { listOfEntries: async () => [] }
	},
	directory: { listVisibleTo: async () => [] },
	members: { listAuthors: async () => [] }
};
