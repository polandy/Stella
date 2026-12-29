import { unexpectedLog } from '../domain/testing';
import { beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { Database } from 'bun:sqlite';
import { type BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { registerFirstAdmin, type AuthUser } from '../auth/accounts';
import { hashPassword, verifyPassword } from '../auth/password';
import type { Clock } from '../clock';
import { createDrizzleAccountRepository } from '../db/account-repository';
import { createDrizzleContactRepository } from '../db/contact-repository';
import * as schema from '../db/schema';
import { createContact } from '../domain/contacts/create-contact';
import { addGiftGroup } from '../domain/gifts/gift-groups';
import { listOccasionEntries, putOnOccasionList } from '../domain/gifts/occasion-list';
import { addGift, listGiftsForContact, markGiftGiven } from '../domain/gifts/gifts';
import { lookUpProduct } from '../domain/gifts/product-lookup';
import { listStoryPage } from '../domain/story/story';
import { demoPicture, demoSource } from '../products/demo';
import type { IdGenerator } from '../id';
import { createServices } from './app-services';
import type { AuthConfig } from './auth';
import { createGiftServices, type GiftWiring } from './gifts';
import { testDb } from '../testing/test-db';

// The gifts group over in-memory SQLite: a gift noted through it shows on its person, and once given in their story.

const clock: Clock = { now: () => Date.UTC(2026, 9, 8, 9) };
let counter = 0;
const ids: IdGenerator = { next: () => `id-${++counter}` };

let sqlite: Database;
let db: BunSQLiteDatabase<typeof schema>;
let wiring: GiftWiring;
let admin: AuthUser;

beforeEach(async () => {
	counter = 0;
	({ sqlite, db } = testDb());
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
	const contacts = createDrizzleContactRepository(db);
	const media = { put: async (key: string) => key, delete: async () => {} };
	const off = { productLookup: false, demo: false, version: '1.2.3' };
	wiring = { log: unexpectedLog, db, clock, ids, contacts, currency: 'CHF', media, ...off };
});

const viewerOf = (user: AuthUser) => ({ id: user.id, householdId: user.householdId });
const actorOf = (user: AuthUser) => ({ userId: user.id, householdId: user.householdId });

async function addPerson(firstName: string) {
	return createContact(
		{ contacts: createDrizzleContactRepository(db), ids, clock },
		{ ...actorOf(admin), defaultVisibility: 'shared', locale: 'en' },
		{ firstName, lastName: 'Pollari' }
	);
}

const SERVICES_CONFIG: AuthConfig = {
	url: 'https://stella.example.test',
	auth: { local: true, oidc: false },
	oidc: {
		issuer: '',
		clientId: '',
		clientSecret: '',
		redirectUri: '',
		scopes: 'openid',
		providerName: 'authelia',
		allowedGroups: [],
		adminGroups: [],
		allowedEmails: [],
		jitProvision: false,
		linkByEmail: false,
		syncRoles: false,
		syncProfile: false,
		rpLogout: false
	}
};

describe('createGiftServices', () => {
	it('hands the gift use-cases the one gift repository the edge reads', () => {
		const gifts = createGiftServices(wiring);
		expect(gifts.giftDeps.gifts).toBe(gifts.gifts);
		expect(gifts.giftDeps.contacts).toBe(wiring.contacts);
	});

	it('reaches the Christmas list through the wired store (§2.25.18)', async () => {
		const { occasionListDeps } = createGiftServices(wiring);
		const annaId = await addPerson('Anna');

		await putOnOccasionList(occasionListDeps, viewerOf(admin), {
			occasion: 'christmas',
			contactId: annaId
		});

		expect(await listOccasionEntries(occasionListDeps, viewerOf(admin), 'christmas')).toEqual([
			{ contactId: annaId, onList: true }
		]);
	});

	it('says what a gift is counted in, as wired (§2.25.16)', () => {
		expect(createGiftServices({ ...wiring, currency: 'EUR' }).currency).toBe('EUR');
	});

	it('looks nothing up when the switch is off', () => {
		const { stockCodeDeps, stockDeps } = createGiftServices(wiring);
		expect(stockCodeDeps).toEqual({
			stock: stockDeps.stock,
			productSources: null,
			productPicture: null
		});
	});

	it.each([true, false])(
		'stands the demo in, sending nothing, with the switch at %p',
		async (productLookup) => {
			const sent = spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no network in tests'));
			try {
				const { stockCodeDeps } = createGiftServices({ ...wiring, productLookup, demo: true });
				expect(stockCodeDeps.productSources).toEqual([demoSource]);
				expect(stockCodeDeps.productPicture).toBe(demoPicture);
				expect(sent).not.toHaveBeenCalled();
			} finally {
				sent.mockRestore();
			}
		}
	);

	it('asks the library, then UPCitemdb, as this version, and logs a refusal without the code', async () => {
		const requests: [string, string | null][] = [];
		const sent = spyOn(globalThis, 'fetch').mockImplementation((async (
			input: RequestInfo | URL,
			init?: RequestInit
		) => {
			requests.push([new URL(String(input)).host, new Headers(init?.headers).get('user-agent')]);
			return new Response('', { status: 429 });
		}) as typeof fetch);
		const warned = spyOn(console, 'warn').mockImplementation(() => {});
		try {
			const { stockCodeDeps } = createGiftServices({ ...wiring, productLookup: true });
			expect(stockCodeDeps.productPicture).not.toBeNull();
			expect(await lookUpProduct(stockCodeDeps.productSources ?? [], '4002051741938')).toEqual({
				status: 'unavailable'
			});
			expect(requests).toEqual([
				['services.dnb.de', 'Stella/1.2.3'],
				['api.upcitemdb.com', 'Stella/1.2.3']
			]);
			expect(warned.mock.calls).toEqual([
				['product lookup failed: dnb answered 429'],
				['product lookup failed: upcitemdb answered 429']
			]);
		} finally {
			sent.mockRestore();
			warned.mockRestore();
		}
	});

	it('wires the injected clock and ids', () => {
		const gifts = createGiftServices(wiring);
		expect(gifts.giftDeps.clock).toBe(clock);
		expect(gifts.giftDeps.ids).toBe(ids);
	});

	it('shows a noted idea on its person', async () => {
		const gifts = createGiftServices(wiring);
		const hilde = await addPerson('Hilde');
		const { giftId } = await addGift(gifts.giftDeps, actorOf(admin), {
			contactId: hilde,
			state: 'idea',
			title: 'Teapot',
			note: null,
			url: null,
			givenOn: null,
			occasion: null,
			visibility: 'shared'
		});
		const listed = await listGiftsForContact(gifts.giftDeps, viewerOf(admin), hilde);
		expect(listed.map((gift) => gift.id)).toEqual([giftId]);
	});

	it('keeps an estimated birth year named while noting an idea for several (D5)', async () => {
		const gifts = createGiftServices(wiring);
		const noah = await addPerson('Noah');
		await addGiftGroup(gifts.giftGroupDeps, actorOf(admin), {
			title: 'Puzzle',
			note: null,
			url: null,
			when: { kind: 'at_age', age: 5 },
			occasion: null,
			visibility: 'shared',
			recipients: [{ contactId: noah, birthYear: '2022' }]
		});
		const stored = await wiring.contacts.findByIdVisibleTo(viewerOf(admin), noah);
		expect(stored).toMatchObject({ birthDate: '2022', birthDatePrecision: 'age' });
	});
});

describe('createServices', () => {
	function services(lookup: { productLookup?: boolean; seedDemo?: boolean } = {}) {
		return createServices({
			// Nothing here touches a file: the media store is lazy on disk.
			config: {
				...SERVICES_CONFIG,
				immich: null,
				nextcloud: null,
				assistant: null,
				sessionSecret: 'a-session-secret',
				updateCheck: false,
				giftCurrency: 'CHF',
				productLookup: false,
				seedDemo: false,
				...lookup,
				updateFeedUrl: '',
				mediaDir: '/nonexistent/stella-media'
			},
			db,
			sqlite,
			clock,
			ids,
			version: '1.0.0'
		});
	}

	it('groups the gifts context under `gifts`, over the people context’s contacts', () => {
		const all = services();
		expect(all.gifts.giftDeps.gifts).toBe(all.gifts.gifts);
		expect(all.gifts.giftDeps.contacts).toBe(all.people.contacts);
	});

	it('wires the lookup from `PRODUCT_LOOKUP` and `SEED_DEMO`', () => {
		const sourcesOf = (lookup?: Parameters<typeof services>[0]) =>
			services(lookup).gifts.stockCodeDeps.productSources;
		expect(sourcesOf()).toBeNull();
		expect(sourcesOf({ productLookup: true })).toHaveLength(2);
		expect(sourcesOf({ seedDemo: true })).toEqual([demoSource]);
	});

	it('reads a given gift into the story from the gifts context’s repository', async () => {
		const all = services();
		expect(all.story.storyDeps.gifts).toBe(all.gifts.gifts);

		const hilde = await addPerson('Hilde');
		const { giftId } = await addGift(all.gifts.giftDeps, actorOf(admin), {
			contactId: hilde,
			state: 'idea',
			title: 'Teapot',
			note: null,
			url: null,
			givenOn: null,
			occasion: null,
			visibility: 'shared'
		});
		await markGiftGiven(all.gifts.giftDeps, actorOf(admin), {
			contactId: hilde,
			giftId,
			givenOn: '2026-10-08',
			occasion: 'birthday'
		});
		const page = await listStoryPage(all.story.storyDeps, viewerOf(admin), hilde, { limit: 5 });
		expect(page.items.map((item) => item.kind)).toEqual(['gift']);
	});
});
