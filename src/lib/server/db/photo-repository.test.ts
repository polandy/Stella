import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Remover, Viewer } from '../access/visibility';
import type { PhotoFileReads, PhotoRepository, StoredPhoto } from '../domain/media/avatars';
import type { FramingRepository, StoredFraming } from '../domain/media/framing';
import { pinGalleryPhoto, type GalleryPhotoReads } from '../domain/media/gallery';
import { createDrizzleFramingRepository } from './framing-repository';
import { createDrizzleGalleryPhotoReads } from './gallery-photo-reads';
import { createDrizzlePhotoFileReads } from './photo-file-reads';
import { createDrizzlePhotoRepository } from './photo-repository';
import * as schema from './schema';
import { testDb } from '../testing/test-db';

const H = 'household-1';
const U1 = 'user-1';
const U2 = 'user-2';
const viewerU1: Viewer = { id: U1, householdId: H };
const viewerU2: Viewer = { id: U2, householdId: H };
const removerU1: Remover = { ...viewerU1, isAdmin: false };
const removerU2: Remover = { ...viewerU2, isAdmin: false };

let db: BunSQLiteDatabase<typeof schema>;
let repo: PhotoRepository;
let gallery: GalleryPhotoReads;
let files: PhotoFileReads;
let framings: FramingRepository;

function seedContact(id: string, visibility: 'shared' | 'private' = 'shared', createdBy = U1) {
	db.insert(schema.contact)
		.values({ id, householdId: H, createdBy, visibility, displayName: id })
		.run();
}

const photo = (over: Partial<StoredPhoto> = {}): StoredPhoto => ({
	takenAt: null,
	id: 'p1',
	householdId: H,
	contactId: 'mara',
	journalEntryId: null,
	createdBy: U1,
	visibility: 'shared',
	filePath: 'p1.jpg',
	thumbPath: 'p1_thumb.jpg',
	mime: 'image/jpeg',
	width: 512,
	height: 512,
	sizeBytes: 1234,
	createdAt: 0,
	...over
});

beforeEach(() => {
	const { db: freshDb } = testDb();
	db = freshDb;
	db.insert(schema.household).values({ id: H, name: 'H' }).run();
	db.insert(schema.user)
		.values([
			{ id: U1, householdId: H, email: 'u1@x.test', name: 'One' },
			{ id: U2, householdId: H, email: 'u2@x.test', name: 'Two' }
		])
		.run();
	repo = createDrizzlePhotoRepository(db);
	gallery = createDrizzleGalleryPhotoReads(db);
	files = createDrizzlePhotoFileReads(db);
	framings = createDrizzleFramingRepository(db);
});

describe('setContactAvatar', () => {
	it('points the contact at the photo', async () => {
		seedContact('mara');
		await repo.insert(photo());
		await repo.setContactAvatar(H, 'mara', 'p1');
		const row = db
			.select({ a: schema.contact.avatarPhotoId })
			.from(schema.contact)
			.where(eq(schema.contact.id, 'mara'))
			.get();
		expect(row?.a).toBe('p1');
	});
});

describe('setContactAvatarIfNone', () => {
	const worn = () =>
		db
			.select({ a: schema.contact.avatarPhotoId })
			.from(schema.contact)
			.where(eq(schema.contact.id, 'mara'))
			.get()?.a;

	it('wears the photo on a contact without an avatar', async () => {
		seedContact('mara');
		await repo.insert(photo());
		await repo.setContactAvatarIfNone(H, 'mara', 'p1');
		expect(worn()).toBe('p1');
	});

	it('leaves the avatar a contact already wears', async () => {
		seedContact('mara');
		await repo.insert(photo());
		await repo.insert(photo({ id: 'p2', filePath: 'p2.jpg', thumbPath: 'p2_thumb.jpg' }));
		await repo.setContactAvatar(H, 'mara', 'p1');
		await repo.setContactAvatarIfNone(H, 'mara', 'p2');
		expect(worn()).toBe('p1');
	});

	it('never wears a photo of another household', async () => {
		seedContact('mara');
		db.insert(schema.household).values({ id: 'h2', name: 'H2' }).run();
		db.insert(schema.user)
			.values({ id: 'u3', householdId: 'h2', email: 'u3@x.test', name: 'Three' })
			.run();
		await repo.insert(photo({ id: 'p-other', householdId: 'h2', createdBy: 'u3' }));
		await repo.setContactAvatarIfNone(H, 'mara', 'p-other');
		expect(worn()).toBeNull();
	});
});

describe('the gallery (docs/dev/02 §2.14)', () => {
	// U1 owns a shared and a private gallery photo on Mara, U2 one of their own; journal photos stay out of every gallery read.
	beforeEach(async () => {
		seedContact('mara');
		await repo.insert(photo({ id: 'g-shared', createdAt: 100 }));
		await repo.insert(photo({ id: 'g-private', visibility: 'private', createdAt: 200 }));
		await repo.insert(photo({ id: 'g-u2', createdBy: U2, createdAt: 300 }));
		db.insert(schema.journalEntry)
			.values({
				id: 'j1',
				contactId: 'mara',
				subjectKey: 'mara',
				createdBy: U1,
				entryDate: '2026-01-01',
				body: 'x'
			})
			.run();
		await repo.insert(photo({ id: 'in-journal', journalEntryId: 'j1', createdAt: 400 }));
		// A caption is written after the upload, the way the interface does it.
		await repo.updateOwnGalleryPhoto({
			householdId: H,
			authorId: U1,
			photoId: 'g-shared',
			caption: 'At the lake'
		});
	});

	it('pins and unpins a gallery photo for everyone who sees it', async () => {
		await repo.setGalleryPhotoPin(H, 'g-shared', 1_000);
		expect(
			(await gallery.listGalleryPhotos(viewerU2, 'mara')).find((p) => p.id === 'g-shared')?.pinnedAt
		).toBe(1_000);
		expect((await gallery.findVisibleGalleryPhoto(viewerU1, 'mara', 'g-shared'))?.pinnedAt).toBe(
			1_000
		);
		await repo.setGalleryPhotoPin(H, 'g-shared', null);
		expect(
			(await gallery.findVisibleGalleryPhoto(viewerU2, 'mara', 'g-shared'))?.pinnedAt
		).toBeNull();
	});

	it('pins nothing but a gallery photo', async () => {
		await repo.setGalleryPhotoPin(H, 'in-journal', 1_000);
		await repo.setGalleryPhotoPin(H, 'g-shared', 1_000);
		const pinOf = (id: string) =>
			db.select().from(schema.photo).where(eq(schema.photo.id, id)).get()?.pinnedAt;
		expect(pinOf('in-journal')).toBeNull();
		// Positive control: the same call does pin a gallery photo.
		expect(pinOf('g-shared')).toBe(1_000);
	});

	it('lets a member pin only a photo they can see, through the use-case and the real scoping', async () => {
		const deps = { gallery, photos: repo, clock: { now: () => 2_000 } };
		const pinOf = (id: string) =>
			db.select().from(schema.photo).where(eq(schema.photo.id, id)).get()?.pinnedAt;
		seedContact('otto');

		// U1's private photo is invisible to U2, so U2 cannot pin it, whether or not it exists.
		expect(
			await pinGalleryPhoto(deps, viewerU2, {
				contactId: 'mara',
				photoId: 'g-private',
				pinned: true
			})
		).toBe(false);
		// Nor through another person's page.
		expect(
			await pinGalleryPhoto(deps, viewerU1, {
				contactId: 'otto',
				photoId: 'g-shared',
				pinned: true
			})
		).toBe(false);
		expect(pinOf('g-private')).toBeNull();
		expect(pinOf('g-shared')).toBeNull();

		// Positive controls: U2 pins the shared photo U1 added, and U1 pins their own private one.
		expect(
			await pinGalleryPhoto(deps, viewerU2, {
				contactId: 'mara',
				photoId: 'g-shared',
				pinned: true
			})
		).toBe(true);
		expect(
			await pinGalleryPhoto(deps, viewerU1, {
				contactId: 'mara',
				photoId: 'g-private',
				pinned: true
			})
		).toBe(true);
		expect(pinOf('g-shared')).toBe(2_000);
		expect(pinOf('g-private')).toBe(2_000);
	});

	it('updates caption and visibility only on the author’s own photo', async () => {
		expect(
			await repo.updateOwnGalleryPhoto({
				householdId: H,
				authorId: U2,
				photoId: 'g-shared',
				caption: 'Mine'
			})
		).toBe(false);
		expect(
			await repo.updateOwnGalleryPhoto({
				householdId: H,
				authorId: U1,
				photoId: 'g-shared',
				caption: 'Ours'
			})
		).toBe(true);
		expect(
			await repo.updateOwnGalleryPhoto({
				householdId: H,
				authorId: U1,
				photoId: 'g-shared',
				visibility: 'private'
			})
		).toBe(true);
		const row = db.select().from(schema.photo).where(eq(schema.photo.id, 'g-shared')).get();
		expect(row).toMatchObject({ caption: 'Ours', visibility: 'private' });
	});

	it('deletes only the author’s own photo and hands back its files', async () => {
		expect(await repo.deleteRemovableGalleryPhoto(removerU2, 'g-shared', null)).toBeNull();
		expect(await repo.deleteRemovableGalleryPhoto(removerU1, 'g-shared', null)).toEqual([
			{ filePath: 'p1.jpg', thumbPath: 'p1_thumb.jpg' }
		]);
		expect(
			db.select().from(schema.photo).where(eq(schema.photo.id, 'g-shared')).get()
		).toBeUndefined();
	});

	it('takes the avatar off the contact when the photo it points at is deleted', async () => {
		await repo.setContactAvatar(H, 'mara', 'g-shared');
		await repo.deleteRemovableGalleryPhoto(removerU1, 'g-shared', null);
		const row = db.select().from(schema.contact).where(eq(schema.contact.id, 'mara')).get();
		expect(row?.avatarPhotoId).toBeNull();
	});
});

describe('framings (docs/dev/02 §2.14)', () => {
	// A framing is a photo row of its own pointing at the gallery photo worn as the avatar.
	const framing = (over: Partial<StoredFraming> = {}): StoredFraming => ({
		...photo({ id: 'f1', filePath: 'f1.jpg', thumbPath: 'f1_thumb.jpg', createdAt: 900 }),
		framingOf: 'g-shared',
		crop: { x: 100, y: 50, size: 300 },
		...over
	});

	beforeEach(async () => {
		seedContact('mara');
		await repo.insert(photo({ id: 'g-shared', createdAt: 100 }));
		await repo.insert(photo({ id: 'g-private', visibility: 'private', createdAt: 200 }));
	});

	it('wears the framing and marks its photo as the one worn, with the square remembered', async () => {
		expect(await framings.replaceFraming(framing())).toEqual([]);
		const contactRow = db.select().from(schema.contact).where(eq(schema.contact.id, 'mara')).get();
		expect(contactRow?.avatarPhotoId).toBe('f1');

		const listed = await gallery.listGalleryPhotos(viewerU1, 'mara');
		// The framing is not a second photo in the gallery.
		expect(listed.map((p) => p.id)).toEqual(['g-private', 'g-shared']);
		expect(listed.find((p) => p.id === 'g-shared')).toMatchObject({
			isAvatar: true,
			framing: { x: 100, y: 50, size: 300 }
		});
		expect(listed.find((p) => p.id === 'g-private')).toMatchObject({
			isAvatar: false,
			framing: null
		});
	});

	it('serves the framing under its own id, to whoever may see its photo', async () => {
		await framings.replaceFraming(framing());
		expect(await files.getVisiblePhotoFile(viewerU2, 'f1', 'thumb')).toEqual({
			path: 'f1_thumb.jpg',
			mime: 'image/jpeg'
		});
	});

	it('replaces the earlier framing of the same photo and hands back its files', async () => {
		await framings.replaceFraming(framing());
		const replaced = await framings.replaceFraming(
			framing({
				id: 'f2',
				filePath: 'f2.jpg',
				thumbPath: 'f2_thumb.jpg',
				crop: { x: 0, y: 0, size: 512 }
			})
		);
		expect(replaced).toEqual([{ filePath: 'f1.jpg', thumbPath: 'f1_thumb.jpg' }]);
		const ids = db
			.select({ id: schema.photo.id })
			.from(schema.photo)
			.all()
			.map((r) => r.id);
		expect(ids.sort()).toEqual(['f2', 'g-private', 'g-shared']);
		const listed = await gallery.listGalleryPhotos(viewerU1, 'mara');
		expect(listed.find((p) => p.id === 'g-shared')?.framing).toEqual({ x: 0, y: 0, size: 512 });
	});

	it('keeps the framing of a photo no longer worn, so choosing it again starts there', async () => {
		await framings.replaceFraming(framing());
		await repo.setContactAvatar(H, 'mara', 'g-private');
		const listed = await gallery.listGalleryPhotos(viewerU1, 'mara');
		expect(listed.find((p) => p.id === 'g-shared')).toMatchObject({
			isAvatar: false,
			framing: { x: 100, y: 50, size: 300 }
		});
		expect(listed.find((p) => p.id === 'g-private')?.isAvatar).toBe(true);
	});

	it('cannot be found, re-scoped or deleted as a gallery photo of its own', async () => {
		await framings.replaceFraming(framing());
		expect(await gallery.findVisibleGalleryPhoto(viewerU1, 'mara', 'f1')).toBeNull();
		expect(
			await repo.updateOwnGalleryPhoto({
				householdId: H,
				authorId: U1,
				photoId: 'f1',
				caption: 'x'
			})
		).toBe(false);
		expect(await repo.deleteRemovableGalleryPhoto(removerU1, 'f1', null)).toBeNull();
		// Positive control: the photo it frames is all of those things.
		expect(await gallery.findVisibleGalleryPhoto(viewerU1, 'mara', 'g-shared')).toMatchObject({
			id: 'g-shared'
		});
	});

	it('follows its photo when the photo is made private', async () => {
		await framings.replaceFraming(framing());
		await repo.updateOwnGalleryPhoto({
			householdId: H,
			authorId: U1,
			photoId: 'g-shared',
			visibility: 'private'
		});
		expect(await files.getVisiblePhotoFile(viewerU2, 'f1', 'thumb')).toBeNull();
		expect(await files.getVisiblePhotoFile(viewerU1, 'f1', 'thumb')).not.toBeNull();
	});

	it('goes with its photo, files and avatar included', async () => {
		await framings.replaceFraming(framing());
		expect(await repo.deleteRemovableGalleryPhoto(removerU1, 'g-shared', null)).toEqual([
			{ filePath: 'p1.jpg', thumbPath: 'p1_thumb.jpg' },
			{ filePath: 'f1.jpg', thumbPath: 'f1_thumb.jpg' }
		]);
		expect(db.select().from(schema.photo).where(eq(schema.photo.id, 'f1')).get()).toBeUndefined();
		const row = db.select().from(schema.contact).where(eq(schema.contact.id, 'mara')).get();
		expect(row?.avatarPhotoId).toBeNull();
	});
});

describe('photo writes are scoped to the household', () => {
	const OTHER = 'household-2';
	const OUT = 'user-out';

	async function photoOfAnotherHousehold() {
		db.insert(schema.household).values({ id: OTHER, name: 'Other' }).run();
		db.insert(schema.user)
			.values({ id: OUT, householdId: OTHER, email: 'out@x.test', name: 'Out' })
			.run();
		db.insert(schema.contact)
			.values({
				id: 'out-kid',
				householdId: OTHER,
				createdBy: OUT,
				visibility: 'shared',
				displayName: 'Out'
			})
			.run();
		await repo.insert(
			photo({ id: 'out-p', householdId: OTHER, contactId: 'out-kid', createdBy: OUT })
		);
	}

	const row = (id: string) => db.select().from(schema.photo).where(eq(schema.photo.id, id)).get()!;
	const avatarOf = (id: string) =>
		db.select().from(schema.contact).where(eq(schema.contact.id, id)).get()!.avatarPhotoId;

	it('setGalleryPhotoPin does not pin another household’s photo', async () => {
		await photoOfAnotherHousehold();
		await repo.setGalleryPhotoPin(H, 'out-p', 5);
		expect(row('out-p').pinnedAt).toBeNull();
	});

	it('updateOwnGalleryPhoto does not caption or hide another household’s photo, whoever claims it', async () => {
		await photoOfAnotherHousehold();
		const changed = await repo.updateOwnGalleryPhoto({
			householdId: H,
			authorId: OUT,
			photoId: 'out-p',
			caption: 'mine now',
			visibility: 'private'
		});
		expect(changed).toBe(false);
		expect(row('out-p')).toMatchObject({ caption: null, visibility: 'shared' });
	});

	it('setContactAvatar does not give another household’s person a photo', async () => {
		await photoOfAnotherHousehold();
		seedContact('mara');
		await repo.insert(photo());
		await repo.setContactAvatar(H, 'out-kid', 'p1');
		await repo.setContactAvatar(H, 'mara', 'out-p');
		expect(avatarOf('out-kid')).toBeNull();
		expect(avatarOf('mara')).toBeNull();
	});

	it('replaceFraming writes nothing for another household’s photo or person', async () => {
		await photoOfAnotherHousehold();
		seedContact('mara');
		await repo.insert(photo());
		const framing = (over: Partial<StoredFraming>): StoredFraming => ({
			...photo({ id: 'f1', filePath: 'f1.jpg', thumbPath: 'f1_thumb.jpg' }),
			framingOf: 'out-p',
			crop: { x: 0, y: 0, size: 100 },
			...over
		});
		expect(await framings.replaceFraming(framing({}))).toEqual([]);
		expect(
			await framings.replaceFraming(framing({ contactId: 'out-kid', framingOf: 'p1' }))
		).toEqual([]);
		expect(
			db
				.select()
				.from(schema.photo)
				.all()
				.map((p) => p.id)
				.sort()
		).toEqual(['out-p', 'p1']);
		expect(avatarOf('out-kid')).toBeNull();
	});
});
