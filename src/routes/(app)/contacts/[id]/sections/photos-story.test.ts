import { describe, expect, test } from 'bun:test';
import type { SectionInput } from './input';
import { photosSection } from './photos';
import { storySection } from './story';

const input = {
	read: {
		gallery: [],
		groupPhotos: [],
		groupPhotosToCut: [],
		storyPage: { items: [], nextCursor: null },
		lastContactedAt: null,
		notes: [],
		family: { ties: [], graph: { nodes: [], edges: [] } }
	},
	ctx: { viewerId: 'u1', nameOf: () => null, nameOfAuthor: () => null },
	contact: { id: 'c1', householdId: 'h1', createdBy: 'u1', visibility: 'shared' },
	person: { householdId: 'h1', ownerId: 'u1', visibility: 'shared' },
	viewer: { id: 'u1', householdId: 'h1' },
	user: { id: 'u1', role: 'member', selfContactId: null },
	remover: { id: 'u1', householdId: 'h1', role: 'member' }
} as unknown as SectionInput;

describe('photosSection', () => {
	test('without Immich there is nothing to link and no promise', async () => {
		const section = await photosSection(input, { immich: null } as never);
		expect(section).toEqual({
			gallery: [],
			immich: null,
			immichPerson: null,
			groupPhotos: [],
			groupPhotosToCut: []
		});
	});
});

describe('storySection', () => {
	test('an empty story asks for no photos and keeps its cursor', async () => {
		const asked: string[][] = [];
		const media = {
			journalPhotos: {
				listJournalPhotosOfEntries: (_v: unknown, _id: string, ids: string[]) => {
					asked.push(ids);
					return Promise.resolve([]);
				}
			},
			entryImmichPhotos: { listOfEntries: () => Promise.resolve(new Map()) }
		};
		const section = await storySection(input, { media, immich: null } as never);
		expect(asked).toEqual([[]]);
		expect(section).toEqual({
			story: { items: [], nextCursor: null },
			lastContactedAt: null,
			notes: []
		});
	});
});
