import { describe, expect, it } from 'bun:test';
import type { Remover } from '../access/visibility';
import { deleteCircle } from './circles/delete-circle';
import { removeCirclePhoto } from './circles/circle-photos';
import { deleteContact } from './contacts/remove-contact';
import { removeStockItem } from './gifts/stock';
import { removeStockPicture, setStockPicture } from './gifts/stock-picture';
import { removeJournalEntry } from './journal/journal';
import { contactRepositoryWith, fixedClock, sequentialIds } from './testing';
import { cutProfilePicture } from './media/cuts';
import { removePhotoFromOwnEntry } from './media/entry-photos';
import { frameAsAvatar } from './media/framing';
import { removeGalleryPhoto } from './media/gallery';

// Each of these removes its rows before its files, so a file that stays must not fail what already happened.

const remover: Remover = { id: 'u1', householdId: 'h1', isAdmin: true };
const actor = { userId: 'u1', householdId: 'h1' };
const clock = fixedClock(5000);
const ids = () => sequentialIds('a1');
const row = { id: 'r1', householdId: 'h1', createdBy: 'u1', visibility: 'shared' as const };
const removable = { id: 'r1', authorId: 'u1' };
const files = { filePath: 'one.jpg', thumbPath: 'one_thumb.jpg' };
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const upload = { image: JPEG, thumb: JPEG, width: 320, height: 200 };
const crop = { x: 0, y: 0, size: 100 };

interface Fakes {
	media: { put(key: string): Promise<string>; delete(path: string): Promise<void> };
	log: { error(msg: string, fields?: object, cause?: unknown): void };
}

const places: [string, string[], (fakes: Fakes) => Promise<unknown>, unknown][] = [
	[
		'a contact',
		['one.jpg', 'one_thumb.jpg'],
		(fakes) =>
			deleteContact(
				{
					contacts: contactRepositoryWith({
						findByIdVisibleTo: async () => ({ ...row, displayName: 'Hans' }) as never,
						deleteDeletableBy: async () => [files]
					}),
					photoFiles: fakes.media,
					log: fakes.log,
					ids: ids(),
					clock
				},
				remover,
				'r1'
			),
		true
	],
	[
		'a journal entry',
		['one.jpg', 'one_thumb.jpg'],
		(fakes) =>
			removeJournalEntry(
				{
					journal: {
						findRemovableBy: async () => removable,
						deleteRemovableBy: async () => [files]
					} as never,
					...fakes,
					ids: ids(),
					clock
				},
				remover,
				'r1'
			),
		true
	],
	[
		'a gallery photo',
		['one.jpg', 'one_thumb.jpg'],
		(fakes) =>
			removeGalleryPhoto(
				{
					photos: {
						findRemovableGalleryPhoto: async () => removable,
						deleteRemovableGalleryPhoto: async () => [files]
					} as never,
					...fakes,
					ids: ids(),
					clock
				},
				remover,
				'r1'
			),
		true
	],
	[
		'a photo of an entry',
		['one.jpg', 'one_thumb.jpg'],
		(fakes) =>
			removePhotoFromOwnEntry(
				{ entries: { deleteOwnEntryPhoto: async () => files } as never, ...fakes },
				'u1',
				{ entryId: 'e1', photoId: 'r1' }
			),
		true
	],
	[
		'a circle',
		['one.jpg', 'one_thumb.jpg', 'one_view.jpg'],
		(fakes) =>
			deleteCircle(
				{
					circles: {
						getVisibleTo: async () => ({ ...row, name: 'Choir' }) as never,
						deleteDeletable: async () => [{ ...files, viewPath: 'one_view.jpg' }]
					},
					...fakes,
					ids: ids(),
					clock
				},
				remover,
				'r1'
			),
		undefined
	],
	[
		'a circle photo',
		['one.jpg', 'one_thumb.jpg', 'one_view.jpg'],
		(fakes) =>
			removeCirclePhoto(
				{
					circlePhotos: {
						findRemovable: async () => removable,
						deleteRemovable: async () => ({ ...files, viewPath: 'one_view.jpg' })
					} as never,
					...fakes,
					ids: ids(),
					clock
				},
				remover,
				{ circleId: 'k1', photoId: 'r1' }
			),
		true
	],
	[
		'a stock item',
		['one.jpg'],
		(fakes) =>
			removeStockItem(
				{
					stock: {
						findVisibleTo: async () => ({ item: row }),
						remove: async () => 'one.jpg'
					} as never,
					...fakes
				},
				actor,
				{ stockItemId: 'r1' }
			),
		{ stockItemId: 'r1' }
	],
	[
		'a stock picture',
		['one.jpg'],
		(fakes) =>
			removeStockPicture(
				{
					stock: { findVisibleTo: async () => ({ item: row }) } as never,
					pictures: { remove: async () => 'one.jpg' } as never,
					...fakes
				},
				actor,
				{ stockItemId: 'r1' }
			),
		undefined
	],
	[
		'a replaced stock picture',
		['one.jpg'],
		(fakes) =>
			setStockPicture(
				{
					stock: { findVisibleTo: async () => ({ item: row, photoId: 'old' }) } as never,
					pictures: { put: async () => ({ photoId: 'p2', unused: 'one.jpg' }) } as never,
					...fakes,
					ids: ids(),
					clock
				},
				actor,
				{ stockItemId: 'r1', upload, onlyIfNone: false }
			),
		'p2'
	],
	[
		'a replaced framing',
		['one.jpg', 'one_thumb.jpg'],
		(fakes) =>
			frameAsAvatar(
				{
					gallery: {
						findVisibleGalleryPhoto: async () => ({ ...row, width: 320, height: 200 })
					} as never,
					framings: { replaceFraming: async () => [files] },
					...fakes,
					ids: ids(),
					clock
				},
				{ id: 'u1', householdId: 'h1' },
				{ contactId: 'c1', photoId: 'r1', crop, upload }
			),
		true
	],
	[
		'a replaced cut',
		['one.jpg', 'one_thumb.jpg'],
		(fakes) =>
			cutProfilePicture(
				{
					cuts: {
						findVisibleGroupPhoto: async () => ({ ...row, width: 320, height: 200 }),
						replaceCut: async () => [files]
					} as never,
					contacts: { findByIdVisibleTo: async () => ({ id: 'c1' }) as never },
					...fakes,
					ids: ids(),
					clock
				},
				{ id: 'u1', householdId: 'h1' },
				{ contactId: 'c1', photoId: 'r1', crop, upload }
			),
		true
	]
];

describe('a file that cannot be deleted after its rows are gone', () => {
	it.each(places)(
		'leaves the removal of %s done and logs the file',
		async (_name, paths, remove, answer) => {
			const deleted: string[] = [];
			const logged: unknown[][] = [];
			const cause = new Error('EACCES');
			const [stuck, ...rest] = paths;
			const result = await remove({
				media: {
					put: async (key) => key,
					delete: async (path) => {
						if (path === stuck) throw cause;
						deleted.push(path);
					}
				},
				log: { error: (...line) => void logged.push(line) }
			});

			expect(result).toEqual(answer);
			expect(deleted).toEqual(rest);
			expect(logged).toEqual([['deleting a media file failed', { file: stuck }, cause]]);
		}
	);
});
