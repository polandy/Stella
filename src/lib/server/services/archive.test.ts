import { unexpectedLog } from '../domain/testing';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { Database } from 'bun:sqlite';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { registerFirstAdmin, type AuthUser } from '../auth/accounts';
import { hashPassword, verifyPassword } from '../auth/password';
import type { Clock } from '../clock';
import { createDrizzleAccountRepository } from '../db/account-repository';
import { createDrizzleContactRepository } from '../db/contact-repository';
import * as schema from '../db/schema';
import { exportHousehold, serialiseDocument } from '../domain/archive/archive';
import { importArchive } from '../domain/archive/import';
import { addGiftGroup } from '../domain/gifts/gift-groups';
import { addGift } from '../domain/gifts/gifts';
import { createContact } from '../domain/contacts/create-contact';
import type { IdGenerator } from '../id';
import { createFileMediaStore } from '../media/file-store';
import { addStockItem, removeStockItem } from '../domain/gifts/stock';
import { setStockPicture } from '../domain/gifts/stock-picture';
import { createServices } from './app-services';
import { createArchiveServices, type ArchiveWiring } from './archive';
import { createGiftServices } from './gifts';
import { testDb } from '../testing/test-db';
import { testConfig } from '../testing/test-config';

// The archive group over in-memory SQLite and a media directory: an export restores through it, writing its images into the one media store.

const clock: Clock = { now: () => Date.UTC(2026, 9, 8, 9) };
let counter = 0;
const ids: IdGenerator = { next: () => `id-${++counter}` };

let sqlite: Database;
let db: BunSQLiteDatabase<typeof schema>;
let mediaDir: string;
let wiring: ArchiveWiring;
let admin: AuthUser;

beforeEach(async () => {
	counter = 0;
	({ sqlite, db } = testDb());
	mediaDir = await mkdtemp(join(tmpdir(), 'stella-archive-services-'));
	admin = await registerFirstAdmin(
		{ accounts: createDrizzleAccountRepository(db), ids, hashPassword, verifyPassword },
		{
			householdName: 'Pollari',
			email: 'andy@example.test',
			name: 'Andy',
			password: 'correct horse battery',
			locale: 'en'
		}
	);
	const media = createFileMediaStore(mediaDir);
	wiring = {
		db,
		sqlite,
		clock,
		ids,
		media,
		convertHeldGifts: createGiftServices({
			log: unexpectedLog,
			db,
			clock,
			ids,
			contacts: createDrizzleContactRepository(db),
			currency: 'CHF',
			productLookup: false,
			demo: false,
			version: '1.0.0',
			media
		}).convertHeldGifts
	};
});

afterEach(async () => {
	await rm(mediaDir, { recursive: true, force: true });
});

const actorOf = (user: AuthUser) => ({ userId: user.id, householdId: user.householdId });

async function addPerson(firstName: string) {
	return createContact(
		{ contacts: createDrizzleContactRepository(db), ids, clock },
		{
			userId: admin.id,
			householdId: admin.householdId,
			defaultVisibility: 'shared',
			locale: 'en'
		},
		{ firstName, lastName: 'Pollari' }
	);
}

describe('createArchiveServices', () => {
	it('restores into the media store it was handed', () => {
		const archive = createArchiveServices(wiring);
		expect(archive.importArchiveDeps.media).toBe(wiring.media);
	});

	it('exports the household and restores the archive back into it', async () => {
		const archive = createArchiveServices(wiring);
		await addPerson('Anna');

		const exported = await exportHousehold(archive.archiveDeps, actorOf(admin));
		expect(exported.fileName).toContain('stella');
		const report = await importArchive(
			archive.importArchiveDeps,
			actorOf(admin),
			{
				documentText: serialiseDocument(exported.document),
				media: new Map([['restored/photo.jpg', new Uint8Array([1, 2, 3])]])
			},
			'en'
		);

		// The same household again: Anna is already here, so nothing is written twice.
		expect(report.household).toBe('Pollari');
		expect(report.skipped.contact).toBe(1);
		expect(report.added.contact ?? 0).toBe(0);
	});

	it('brings one idea for several people back as one group, with a gift each', async () => {
		const archive = createArchiveServices(wiring);
		const gifts = createGiftServices({
			log: unexpectedLog,
			db,
			clock,
			ids,
			contacts: createDrizzleContactRepository(db),
			currency: 'CHF',
			productLookup: false,
			demo: false,
			version: '1.0.0',
			media: wiring.media
		});
		const recipients = [await addPerson('Mia'), await addPerson('Ben')].map((contactId) => ({
			contactId
		}));
		const { groupId } = await addGiftGroup(gifts.giftGroupDeps, actorOf(admin), {
			title: 'Puzzle',
			note: null,
			url: null,
			when: null,
			occasion: null,
			visibility: 'shared',
			recipients
		});
		const exported = await exportHousehold(archive.archiveDeps, actorOf(admin));
		db.delete(schema.gift).run();
		db.delete(schema.giftGroup).run();

		const report = await importArchive(
			archive.importArchiveDeps,
			actorOf(admin),
			{ documentText: serialiseDocument(exported.document), media: new Map() },
			'en'
		);

		expect(report.added.gift_group).toBe(1);
		expect(report.added.gift).toBe(2);
		const back = await gifts.giftGroupDeps.groups.findVisibleTo(
			{ id: admin.id, householdId: admin.householdId },
			groupId
		);
		expect(back?.group.title).toBe('Puzzle');
		expect(back?.gifts.map((g) => g.groupId)).toEqual([groupId, groupId]);
	});

	it('brings back what a gift was worth, a free gift included (§2.25.16)', async () => {
		const archive = createArchiveServices(wiring);
		const gifts = createGiftServices({
			log: unexpectedLog,
			db,
			clock,
			ids,
			contacts: createDrizzleContactRepository(db),
			currency: 'CHF',
			productLookup: false,
			demo: false,
			version: '1.0.0',
			media: wiring.media
		});
		const contactId = await addPerson('Mia');
		const gift = (title: string, value: number | null) =>
			addGift(gifts.giftDeps, actorOf(admin), {
				contactId,
				state: 'idea',
				title,
				note: null,
				url: null,
				givenOn: null,
				occasion: null,
				visibility: 'shared',
				value
			});
		await gift('Puzzle', 45);
		await gift('Card', 0);
		await gift('Flowers', null);
		const exported = await exportHousehold(archive.archiveDeps, actorOf(admin));
		db.delete(schema.gift).run();

		await importArchive(
			archive.importArchiveDeps,
			actorOf(admin),
			{ documentText: serialiseDocument(exported.document), media: new Map() },
			'en'
		);

		const back = db.select().from(schema.gift).all();
		expect(back.map((g) => [g.title, g.value]).sort()).toEqual([
			['Card', 0],
			['Flowers', null],
			['Puzzle', 45]
		]);
	});
});

describe('the picture of a stock item in an archive (§2.25.17)', () => {
	const bytes = (last: number) => new Uint8Array([0xff, 0xd8, 0xff, last]);
	let deps: ReturnType<typeof createGiftServices>['stockDeps'];
	let stockItemId: string;
	const set = (last: number) =>
		setStockPicture(deps, actorOf(admin), {
			stockItemId,
			upload: { image: bytes(last), thumb: bytes(last), width: 4, height: 3 },
			onlyIfNone: false
		});
	const restore = (documentText: string, photoId: string) =>
		importArchive(
			createArchiveServices(wiring).importArchiveDeps,
			actorOf(admin),
			{ documentText, media: new Map([[`${photoId}.jpg`, bytes(1)]]) },
			'en'
		);
	const shown = async () =>
		(await deps.stock.findVisibleTo({ id: admin.id, householdId: admin.householdId }, stockItemId))
			?.photoId;

	beforeEach(async () => {
		const contacts = createDrizzleContactRepository(db);
		const { media } = wiring;
		deps = createGiftServices({
			log: unexpectedLog,
			db,
			clock,
			ids,
			contacts,
			currency: 'CHF',
			productLookup: false,
			demo: false,
			version: '1.0.0',
			media
		}).stockDeps;
		const lego = { title: 'Lego', note: null, url: null, count: 1, visibility: 'shared' as const };
		({ stockItemId } = await addStockItem(deps, actorOf(admin), lego));
	});

	it('comes back on its item, with its file', async () => {
		const photoId = await set(1);
		const exported = await exportHousehold(
			createArchiveServices(wiring).archiveDeps,
			actorOf(admin)
		);
		await removeStockItem(deps, actorOf(admin), { stockItemId });
		expect(await wiring.media.read(`${photoId}.jpg`)).toBeNull();

		const report = await restore(serialiseDocument(exported.document), photoId);
		expect(report.added).toMatchObject({ gift_stock_item: 1, photo: 1 });
		expect(await shown()).toBe(photoId);
		expect(await wiring.media.read(`${photoId}.jpg`)).toEqual(bytes(1));
	});

	it('never puts a second one on an item that has got another since', async () => {
		const old = await set(1);
		const exported = await exportHousehold(
			createArchiveServices(wiring).archiveDeps,
			actorOf(admin)
		);
		const now = await set(2);
		const report = await restore(serialiseDocument(exported.document), old);
		expect(report.skipped.photo).toBe(1);
		expect(db.select({ id: schema.photo.id }).from(schema.photo).all()).toEqual([{ id: now }]);
		expect(await shown()).toBe(now);
	});
});

describe('restoring an archive from before gift records', () => {
	it('makes gifts of its gift notes and gift touchpoints, on their old days', async () => {
		const archive = createArchiveServices(wiring);
		const anna = await addPerson('Anna');
		const ben = await addPerson('Ben');
		db.insert(schema.note)
			.values({
				id: 'monica:gift:7',
				contactId: anna,
				createdBy: admin.id,
				title: 'Gift',
				body: '🎁 **Teapot** — offered, 12 October 2023\n\nCast iron',
				createdAt: 1_000,
				updatedAt: 1_000
			})
			.run();
		db.insert(schema.interaction)
			.values({
				id: 'touch-1',
				contactId: anna,
				createdBy: admin.id,
				kind: 'gift' as 'other',
				title: 'Birthday wine',
				happenedAt: '2024-05-02'
			})
			.run();
		db.insert(schema.interactionParticipant)
			.values({ interactionId: 'touch-1', contactId: ben })
			.run();
		const exported = await exportHousehold(archive.archiveDeps, actorOf(admin));
		// The household lost them since; the older archive brings them back.
		db.delete(schema.note).run();
		db.delete(schema.interaction).run();

		const report = await importArchive(
			archive.importArchiveDeps,
			actorOf(admin),
			{ documentText: serialiseDocument(exported.document), media: new Map() },
			'en'
		);

		expect(report.warnings).toContainEqual({ code: 'giftsConverted', count: 3 });
		const gifts = db
			.select({
				id: schema.gift.id,
				contactId: schema.gift.contactId,
				state: schema.gift.state,
				title: schema.gift.title,
				givenOn: schema.gift.givenOn
			})
			.from(schema.gift)
			.orderBy(schema.gift.id)
			.all();
		expect(gifts).toEqual([
			{
				id: 'monica:gift:7',
				contactId: anna,
				state: 'given',
				title: 'Teapot',
				givenOn: '2023-10-12'
			},
			{
				id: 'touch-1',
				contactId: anna,
				state: 'given',
				title: 'Birthday wine',
				givenOn: '2024-05-02'
			},
			{
				id: `touch-1:${ben}`,
				contactId: ben,
				state: 'given',
				title: 'Birthday wine',
				givenOn: '2024-05-02'
			}
		]);
		expect(db.select().from(schema.note).all()).toEqual([]);
		expect(db.select().from(schema.interaction).all()).toEqual([]);
	});
});

describe('createServices', () => {
	it('groups the archive context under `archive`, over the media context’s store', () => {
		const config = testConfig();
		const services = createServices({
			config: {
				...config,
				immich: null,
				nextcloud: null,
				assistant: null,
				sessionSecret: 'a-session-secret',
				updateCheck: false,
				giftCurrency: 'CHF',
				productLookup: false,
				seedDemo: false,
				updateFeedUrl: '',
				mediaDir
			},
			db,
			sqlite,
			clock,
			ids,
			version: '1.0.0'
		});
		expect(services.archive.importArchiveDeps.media).toBe(services.media.store);
		expect(services.archive.importDeps.clock).toBe(clock);
		expect(services.archive.contactReviewDeps.sources).toBe(
			services.archive.reviewViewDeps.sources
		);
	});
});
