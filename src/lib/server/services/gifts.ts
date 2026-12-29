import type { Logger } from '../log/logger';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import type { Clock } from '../clock';
import type { Config } from '../config';
import { DEFAULT_LOCALE } from '#lib/i18n/locales.js';
import { createTranslator } from '#lib/i18n/translate.js';
import { createDrizzleGiftGroupRepository } from '../db/gift-group-repository';
import { createDrizzleGiftRepository } from '../db/gift-repository';
import { createDrizzleHeldGiftRepository } from '../db/held-gift-repository';
import { createDrizzleImportantDateRepository } from '../db/important-date-repository';
import { createDrizzleCircleMembershipReads } from '../db/circle-membership-reads';
import { createDrizzleHomeReads } from '../db/home-repository';
import { createDrizzleKinshipGraphReads } from '../db/kinship-graph-read';
import { createDrizzleOccasionListStore } from '../db/occasion-list-repository';
import { createDrizzleOwnPersonReads } from '../db/own-person-reads';
import { createDrizzleStockPictureStore } from '../db/stock-picture-repository';
import { createDrizzleStockRepository } from '../db/stock-repository';
import { demoPicture, demoSource } from '../products/demo';
import { createDnbSource } from '../products/dnb';
import { logged } from '../products/logged';
import { createPictureFetcher } from '../products/picture';
import { createUpcitemdbSource } from '../products/upcitemdb';
import type * as schema from '../db/schema';
import type { GiftGroupDeps } from '../domain/gifts/gift-groups';
import type { GiftDeps, GiftRepository } from '../domain/gifts/gifts';
import type { GroupShortcutDeps } from '../domain/gifts/group-shortcuts';
import type { OccasionListDeps } from '../domain/gifts/occasion-list';
import type { StockCodeDeps } from '../domain/gifts/stock-code';
import type { StockPictureDeps } from '../domain/gifts/stock-picture';
import type { MediaStore } from '../domain/media/avatars';
import { convertHeldGifts, type HeldGiftsReport } from '../domain/gifts/held-gifts';
import type { IdGenerator } from '../id';

// The `gifts` context (docs/dev/08 §8.3, docs/dev/02 §2.25); the story context reads its repository for given and received gifts.
export interface GiftServices {
	/** The one gift repository: the card, the use-cases and the story read it. */
	gifts: GiftRepository;
	giftDeps: GiftDeps;
	/** One idea for several people (docs/dev/02 §2.25.11), noted on `/gifts/several`. */
	giftGroupDeps: GiftGroupDeps;
	/** The family, homes and circles that form offers at one tap; read-only. */
	giftGroupShortcutDeps: GroupShortcutDeps;
	/** The household's presents bought ahead (docs/dev/02 §2.25.17), on `/gifts/stock`, and their pictures. */
	stockDeps: StockPictureDeps;
	/** A code looked up for the stock form, at `/api/stock/lookup`. */
	stockCodeDeps: StockCodeDeps;
	/** Who was put on or taken off the household's Christmas list by hand (docs/dev/02 §2.25.18). */
	occasionListDeps: OccasionListDeps;
	/** What a gift's value is counted in (docs/dev/02 §2.25.16); empty, the number alone. */
	currency: string;
	/** Converts gifts still held as Monica notes or touchpoints (docs/dev/02 §2.25.4); run at start and after a restore, logging what it did. */
	convertHeldGifts: () => Promise<HeldGiftsReport>;
}

/** What the gifts context reads of the configuration. */
export type GiftWiringConfig = Pick<Config, 'giftCurrency' | 'productLookup' | 'seedDemo'>;

export interface GiftWiring {
	db: BunSQLiteDatabase<typeof schema>;
	clock: Clock;
	ids: IdGenerator;
	/** Whom a gift may be noted for; the people context owns the repository. */
	contacts: GiftDeps['contacts'];
	/** Where the picture of a stock item is kept: the media context's store. */
	media: Pick<MediaStore, 'put' | 'delete'>;
	log: Pick<Logger, 'error'>;
	/** From `GIFT_CURRENCY` (docs/dev/02 §2.25.16). */
	currency: string;
	/** From `PRODUCT_LOOKUP`. */
	productLookup: boolean;
	/** From `SEED_DEMO`: an in-memory source instead of the catalogues. */
	demo: boolean;
	/** So the lookup's requests identify themselves. */
	version: string;
}

/** The demo stands in whatever the switch says, as it sends nothing out. */
function productLookupDeps({
	productLookup,
	demo,
	version
}: Pick<GiftWiring, 'productLookup' | 'demo' | 'version'>): Omit<StockCodeDeps, 'stock'> {
	if (demo) return { productSources: [demoSource], productPicture: demoPicture };
	if (!productLookup) return { productSources: null, productPicture: null };
	return {
		productSources: [
			logged('dnb', createDnbSource({ version })),
			logged('upcitemdb', createUpcitemdbSource({ version }))
		],
		productPicture: createPictureFetcher({ version })
	};
}

export function createGiftServices({
	db,
	clock,
	ids,
	contacts,
	media,
	log,
	currency,
	productLookup,
	demo,
	version
}: GiftWiring): GiftServices {
	const gifts = createDrizzleGiftRepository(db);
	const ownPeople = createDrizzleOwnPersonReads(db);
	const kinship = createDrizzleKinshipGraphReads(db);
	const stock = createDrizzleStockRepository(db);
	return {
		gifts,
		currency,
		giftDeps: { gifts, ownPeople, kinship, contacts, ids, clock },
		giftGroupDeps: {
			groups: createDrizzleGiftGroupRepository(db),
			ownPeople,
			contacts,
			birthYears: createDrizzleImportantDateRepository(db),
			ids,
			clock
		},
		stockDeps: {
			stock,
			pictures: createDrizzleStockPictureStore(db),
			media,
			log,
			ids,
			clock
		},
		stockCodeDeps: { stock, ...productLookupDeps({ productLookup, demo, version }) },
		occasionListDeps: { occasionList: createDrizzleOccasionListStore(db), contacts, clock },
		giftGroupShortcutDeps: {
			kinship,
			homeReads: createDrizzleHomeReads(db),
			memberships: createDrizzleCircleMembershipReads(db)
		},
		convertHeldGifts: () =>
			convertHeldGifts({
				held: createDrizzleHeldGiftRepository(db),
				untitled: (locale) => createTranslator(locale ?? DEFAULT_LOCALE)('gifts.untitled'),
				log: (line) => console.info(line)
			})
	};
}
