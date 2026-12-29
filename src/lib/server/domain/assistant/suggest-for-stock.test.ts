import { beforeEach, describe, expect, it } from 'bun:test';
import { eq } from 'drizzle-orm';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { createOpenAiCompatibleModel } from '../../assistant/openai-compatible';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { testConfig } from '../../testing/test-config';
import { testDb } from '../../testing/test-db';
import { fixedClock } from '../testing/clock';
import { sequentialIds } from '../testing/ids';
import {
	AssistantAnswerUnreadableError,
	AssistantTimedOutError,
	AssistantUnreachableError,
	type CompletionRequest,
	type LanguageModel
} from './ports';
import {
	suggestForStock,
	type StockSuggestDeps,
	type StockSuggestInput
} from './suggest-for-stock';

// *Who could this suit?* and *Ask the assistant* (docs/dev/02 §2.28.18) over the real reads and a scripted model.

const TODAY = '2026-12-20';
const ME = { id: 'u1', householdId: 'h1' };
const open = () => new AbortController().signal;

let db: BunSQLiteDatabase<typeof schema>;
let deps: StockSuggestDeps;
let asked: CompletionRequest[];

const addPerson = (id: string, birthDate: string | null = null) =>
	db
		.insert(schema.contact)
		.values({
			id,
			householdId: 'h1',
			createdBy: 'u1',
			displayName: id,
			firstName: id,
			birthDate,
			birthDatePrecision: 'full'
		})
		.run();

const addItem = (id: string, more: Partial<typeof schema.giftStockItem.$inferInsert> = {}) =>
	db
		.insert(schema.giftStockItem)
		.values({ id, householdId: 'h1', createdBy: 'u1', title: id, count: 1, ...more })
		.run();

const addGift = (id: string, contactId: string, more: Partial<typeof schema.gift.$inferInsert>) =>
	db
		.insert(schema.gift)
		.values({ id, contactId, createdBy: 'u1', state: 'given', title: id, ...more })
		.run();

beforeEach(() => {
	const base = testDb();
	db = base.db;
	db.insert(schema.household).values({ id: 'h1', name: 'H' }).run();
	db.insert(schema.user)
		.values({ id: 'u1', householdId: 'h1', email: 'a@x.test', name: 'A' })
		.run();
	const { assistant } = createServices({
		config: testConfig({ assistant: { mode: 'demo' } }),
		db,
		sqlite: base.sqlite,
		clock: fixedClock(Date.UTC(2026, 11, 20, 9)),
		ids: sequentialIds(),
		version: '1.0.0'
	});
	asked = [];
	deps = { ...assistant!.suggestDeps, deadline: open };
});

/** A model that answers with these matches, each a person, an item and what else is said. */
const answering = (...matches: [string, string, object?][]): LanguageModel => ({
	complete: async (request) => {
		asked.push(request);
		return {
			matches: matches.map(([person, item, more]) => ({
				person,
				item,
				reason: 'Fits.',
				occasion: null,
				...more
			}))
		};
	}
});

type Asked = { stockId: string } | { personId: string };
const suggest = (about: Asked, model: LanguageModel, more: Partial<StockSuggestInput> = {}) =>
	suggestForStock({ ...deps, model }, ME, {
		today: TODAY,
		language: 'en',
		signal: open(),
		...about,
		...more
	});

/** The ref a name stands under in the prompt asked last. */
const linesOf = (block: 'people' | 'presents') =>
	new RegExp(`<${block}>\n([\\s\\S]*?)\n</${block}>`)
		.exec(asked.at(-1)!.user)![1]!
		.split('\n')
		.filter((line) => /^[PS]\d+:/.test(line));

describe('for an item', () => {
	it('offers the shortlist and then who got something lately, and turns matches into cards', async () => {
		addPerson('Mia', '2019-02-14');
		addPerson('Old', '1950-06-01');
		addGift('scarf', 'Old', { givenOn: '2025-06-01' });
		addPerson('Far', '1950-06-01');
		addItem('kite', { ageFrom: 6, ageTo: 9 });
		const found = await suggest(
			{ stockId: 'kite' },
			answering(['P1', 'S1', { occasion: 'birthday', reason: 'Loves wind.' }])
		);
		expect(linesOf('people').map((line) => line.split(',')[0])).toEqual(['P1: Mia', 'P2: Old']);
		expect(found).toEqual({
			cards: [
				{
					contactId: 'Mia',
					stockItemId: 'kite',
					reason: 'Loves wind.',
					occasion: 'birthday',
					on: '2027-02-14'
				}
			],
			leftOut: 0
		});
	});

	it('drops and counts whom the ages rule out on the day of the occasion', async () => {
		// Five on Christmas Eve, six on the birthday.
		addPerson('Mia', '2021-02-14');
		addGift('scarf', 'Mia', { givenOn: '2026-06-01' });
		addItem('kite', { ageFrom: 6 });
		const on = (occasion: string) =>
			suggest({ stockId: 'kite' }, answering(['P1', 'S1', { occasion }]));
		expect(await on('christmas')).toEqual({ cards: [], leftOut: 1 });
		expect((await on('birthday'))?.cards).toHaveLength(1);
	});

	it('never offers whoever holds an open piece, and drops a ref made up for them', async () => {
		addPerson('Ben');
		addPerson('Mia');
		addItem('kite', { count: 2 });
		addGift('g', 'Ben', { state: 'bought', stockItemId: 'kite', title: 'kite' });
		const found = await suggest({ stockId: 'kite' }, answering(['P2', 'S1'], ['P1', 'S1']));
		expect(linesOf('people').map((line) => line.split(',')[0])).toEqual(['P1: Mia']);
		expect(found).toMatchObject({ cards: [{ contactId: 'Mia' }], leftOut: 1 });
	});

	it('sends twenty people at most, and never the whole roster', async () => {
		for (let i = 10; i < 50; i++) {
			addPerson(`p${i}`);
			addGift(`g${i}`, `p${i}`, { givenOn: '2026-06-01' });
		}
		addItem('kite');
		await suggest({ stockId: 'kite' }, answering());
		expect(linesOf('people')).toHaveLength(20);
	});

	it('asks nobody about an item with nothing free, or with nobody to give it to', async () => {
		addItem('kite');
		expect(await suggest({ stockId: 'kite' }, answering())).toEqual({ cards: [], leftOut: 0 });
		addPerson('Ben');
		addPerson('Mia');
		addGift('g', 'Ben', { state: 'bought', stockItemId: 'kite', title: 'kite' });
		expect(await suggest({ stockId: 'kite' }, answering())).toEqual({ cards: [], leftOut: 0 });
		expect(asked).toEqual([]);
	});

	it('leaves out who has died', async () => {
		addPerson('Mia');
		addPerson('Opa');
		db.update(schema.contact).set({ isDeceased: 1 }).where(eq(schema.contact.id, 'Opa')).run();
		addItem('kite');
		await suggest({ stockId: 'kite' }, answering());
		expect(linesOf('people').map((line) => line.split(',')[0])).toEqual(['P1: Mia']);
	});

	it('is null for an item that is gone', async () => {
		expect(await suggest({ stockId: 'gone' }, answering())).toBeNull();
	});
});

describe('what a present and a person are called', () => {
	it('takes last names out of an item’s note, and goes by the first word where no first name is stored', async () => {
		addPerson('Mia');
		db.update(schema.contact)
			.set({ firstName: null, displayName: 'Rosa Winter' })
			.where(eq(schema.contact.id, 'Mia'))
			.run();
		addPerson('Nina');
		db.update(schema.contact)
			.set({ lastName: 'Probst', displayName: 'Nina Probst' })
			.where(eq(schema.contact.id, 'Nina'))
			.run();
		addItem('kite', { note: 'Seen with Nina Probst' });
		await suggest({ stockId: 'kite' }, answering());
		expect(linesOf('presents')).toEqual(['S1: kite, note: Seen with Nina']);
		expect(
			linesOf('people')
				.map((line) => line.split(',')[0])
				.sort()
		).toEqual(['P1: Nina', 'P2: Rosa']);
		expect(asked[0]!.user).not.toMatch(/Winter|Probst/);
	});
});

describe('a present only the member sees', () => {
	it('leaves nothing to ask the model about for a person when it is all there is', async () => {
		addPerson('Mia');
		addItem('secret', { visibility: 'private' });
		expect(await suggest({ personId: 'Mia' }, answering())).toEqual({ cards: [], leftOut: 0 });
		expect(asked).toEqual([]);
	});

	it('is told when it is the one asked about, never beside others for a person', async () => {
		addPerson('Mia');
		addItem('kite');
		addItem('secret', { visibility: 'private', note: 'hush' });
		await suggest({ personId: 'Mia' }, answering());
		expect(linesOf('presents')).toEqual(['S1: kite']);
		expect(asked[0]!.user).not.toMatch(/secret|hush/);
		await suggest({ stockId: 'secret' }, answering());
		expect(linesOf('presents')).toEqual(['S1: secret, note: hush']);
	});
});

describe('for a person', () => {
	it('offers the picker’s items in its order, and keeps to the picker’s occasion', async () => {
		addPerson('Mia', '2019-02-14');
		addGift('candle', 'Mia', { givenOn: '2025-12-24' });
		addItem('toddler', { ageTo: 3, boughtOn: '2026-01-01' });
		addItem('candle', { boughtOn: '2026-01-02' });
		addItem('kite', { ageFrom: 6, boughtOn: '2026-01-03' });
		addItem('held', { count: 2 });
		addGift('g', 'Mia', { state: 'bought', stockItemId: 'held', title: 'held' });
		const found = await suggest(
			{ personId: 'Mia' },
			answering(['P1', 'S1', { occasion: 'birthday' }], ['P1', 'S2'], ['P1', 'S3'], ['P1', 'S4'])
		);
		expect(linesOf('presents')).toEqual([
			'S1: kite, ages 6+',
			'S2: candle, got one like it in 2025',
			'S3: toddler, ages up to 3'
		]);
		expect(found?.cards.map((card) => [card.stockItemId, card.occasion, card.on])).toEqual([
			['kite', 'christmas', '2026-12-24'],
			['candle', 'christmas', '2026-12-24']
		]);
		// The toddler's present is outside the ages, S4 was never given out.
		expect(found?.leftOut).toBe(2);
	});

	it('sends thirty items at most', async () => {
		addPerson('Mia');
		for (let i = 0; i < 35; i++) addItem(`item${i}`);
		await suggest({ personId: 'Mia' }, answering());
		expect(linesOf('presents')).toHaveLength(30);
	});

	it('asks nobody with nothing free, and is null for somebody gone', async () => {
		addPerson('Mia');
		expect(await suggest({ personId: 'Mia' }, answering())).toEqual({ cards: [], leftOut: 0 });
		expect(await suggest({ personId: 'gone' }, answering())).toBeNull();
		expect(asked).toEqual([]);
	});

	it('shows five cards at most', async () => {
		addPerson('Mia');
		for (let i = 0; i < 7; i++) addItem(`item${i}`);
		const all = Array.from({ length: 7 }, (_, i): [string, string] => ['P1', `S${i + 1}`]);
		expect((await suggest({ personId: 'Mia' }, answering(...all)))?.cards).toHaveLength(5);
	});
});

describe('when the model fails', () => {
	beforeEach(() => {
		addPerson('Mia');
		addItem('kite');
	});
	const failing = (error: unknown): LanguageModel => ({ complete: () => Promise.reject(error) });
	const ofContent = (content: string) =>
		createOpenAiCompatibleModel({
			url: 'http://model/v1',
			model: 'm',
			apiKey: null,
			temperature: 0,
			reasoningEffort: 'none',
			fetch: Object.assign(async () => Response.json({ choices: [{ message: { content } }] }), {
				preconnect: fetch.preconnect
			})
		});

	it('refuses broken JSON and an answer of another shape as unreadable', async () => {
		for (const content of ['{"matches":[{"person":"P1"', 'Sure! Mia.', '{"cards":[]}', ''])
			await expect(suggest({ stockId: 'kite' }, ofContent(content))).rejects.toBeInstanceOf(
				AssistantAnswerUnreadableError
			);
	});

	it('passes on an unreachable model and a timeout as what they are', async () => {
		const down = new AssistantUnreachableError('refused');
		await expect(suggest({ stockId: 'kite' }, failing(down))).rejects.toBe(down);
		const slow = new AssistantTimedOutError();
		await expect(suggest({ stockId: 'kite' }, failing(slow))).rejects.toBe(slow);
	});

	/** A model that answers only by being given up. */
	const waiting: LanguageModel = {
		complete: ({ signal }) =>
			new Promise((_, reject) =>
				signal.addEventListener('abort', () => reject(signal.reason), { once: true })
			)
	};

	it('hands the model a signal that both the browser and the deadline end', async () => {
		const browser = new AbortController();
		const cancelled = suggest({ stockId: 'kite' }, waiting, { signal: browser.signal });
		browser.abort('cancelled');
		await expect(cancelled).rejects.toBe('cancelled');

		const deadline = new AbortController();
		deps = { ...deps, deadline: () => deadline.signal };
		const late = suggest({ stockId: 'kite' }, waiting);
		deadline.abort('late');
		await expect(late).rejects.toBe('late');
	});

	it('does not ask at all once the browser has gone', async () => {
		const gone = new AbortController();
		gone.abort('gone');
		await expect(suggest({ stockId: 'kite' }, answering(), { signal: gone.signal })).rejects.toBe(
			'gone'
		);
		expect(asked).toEqual([]);
	});
});
