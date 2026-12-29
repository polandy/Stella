import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';
import { eq, inArray } from 'drizzle-orm';
import { mentionToken } from '../../mentions/mentions';
import * as schema from '../db/schema';
import type { CompletionRequest } from '../domain/assistant/ports';
import type { StockReadDeps } from '../domain/assistant/stock-reads';
import { suggestForStock, type StockSuggestDeps } from '../domain/assistant/suggest-for-stock';
import { fixedClock } from '../domain/testing/clock';
import { sequentialIds } from '../domain/testing/ids';
import { createServices } from '../services/app-services';
import { testConfig } from '../testing/test-config';
import { H1, seedParityDb, U1, U2, VIEWERS } from './visibility-parity.fixture';

// What user 2 can make Stella tell the model (docs/dev/02 §2.28.18): nothing hidden from them or private to them alone.
// Each case also runs against a read that leaks it, so a check that cannot fail would show.

const TODAY = '2026-12-20';
const AUTHOR = VIEWERS.u1!;
const ASKING = VIEWERS.u2!;

let db: ReturnType<typeof seedParityDb>;
let deps: StockSuggestDeps;
let asked: CompletionRequest[];

beforeEach(() => {
	db = seedParityDb();
	const shared = { contactId: 'c-shared', visibility: 'shared' } as const;
	const secret = { contactId: 'c-shared', visibility: 'private' } as const;
	const rename = (id: string, firstName: string, lastName: string) =>
		db
			.update(schema.contact)
			.set({ firstName, lastName, displayName: `${firstName} ${lastName}` })
			.where(eq(schema.contact.id, id))
			.run();
	rename('c-shared', 'Lea', 'Muster');
	rename('c-self-u2', 'Nina', 'Probst');
	rename('c-priv-u1', 'Viktor', 'Geheim');
	rename('c-priv-u2', 'Otto', 'Eigen');
	db.insert(schema.note)
		.values([
			{
				id: 'x1',
				...shared,
				createdBy: U1,
				body: `Flies kites with ${mentionToken('c-priv-u1')} and Nina Probst, says Probst`
			},
			{ id: 'x2', ...secret, createdBy: U1, body: 'other-private-note' },
			{ id: 'x3', ...secret, createdBy: U2, body: 'own-private-note' }
		])
		.run();
	// Five ideas are told at most: the fixture's own would crowd out the ones looked for.
	db.delete(schema.gift)
		.where(inArray(schema.gift.id, ['g-shared', 'g-shared-u2']))
		.run();
	const given = { state: 'given', givenOn: '2026-02-01' } as const;
	db.insert(schema.gift)
		.values([
			{ id: 'x4', ...shared, createdBy: U1, state: 'idea', title: 'shared-idea' },
			{ id: 'x5', ...shared, createdBy: U1, ...given, title: 'shared-given' },
			{ id: 'x6', ...secret, createdBy: U1, state: 'idea', title: 'other-private-idea' },
			{ id: 'x7', ...secret, createdBy: U1, ...given, title: 'other-private-given' },
			{ id: 'x8', ...secret, createdBy: U2, state: 'idea', title: 'own-private-idea' },
			{ id: 'x9', ...secret, createdBy: U2, ...given, title: 'own-private-given' }
		])
		.run();
	const name = (id: string, title: string) =>
		db.update(schema.giftStockItem).set({ title }).where(eq(schema.giftStockItem.id, id)).run();
	name('st-shared', 'shared-item');
	name('st-priv-u1', 'other-private-item');
	name('st-surprise-u2', 'surprise-item');
	name('st-foreign', 'foreign-item');
	db.insert(schema.contactField)
		.values([
			{ id: 'f1', contactId: 'c-shared', kind: 'phone', value: '044 555 01 23' },
			{ id: 'f2', contactId: 'c-shared', kind: 'school', value: '2nd grade' }
		])
		.run();
	db.insert(schema.relationship)
		.values({
			id: 'r-own',
			householdId: H1,
			fromContactId: 'c-self-u2',
			toContactId: 'c-shared',
			typeId: 'rt-friend',
			createdBy: U1
		})
		.run();

	const { assistant } = createServices({
		config: testConfig({ assistant: { mode: 'demo' } }),
		db,
		sqlite: db.$client,
		clock: fixedClock(Date.UTC(2026, 11, 20, 9)),
		ids: sequentialIds(),
		version: '1.0.0'
	});
	asked = [];
	deps = {
		...assistant!.suggestDeps,
		model: {
			complete: async (request) => {
				asked.push(request);
				return { matches: [] };
			}
		}
	};
});

/** Every prompt user 2 can cause: about each item and each person there is, theirs to see or not. */
async function prompts(reads: StockReadDeps = deps.reads): Promise<string> {
	asked = [];
	const input = {
		today: TODAY,
		language: 'en' as const,
		signal: new AbortController().signal
	};
	for (const { id } of db.select().from(schema.giftStockItem).all())
		await suggestForStock({ ...deps, reads }, ASKING, { ...input, stockId: id });
	for (const { id } of db.select().from(schema.contact).all())
		await suggestForStock({ ...deps, reads }, ASKING, { ...input, personId: id });
	return asked
		.map(({ system, user, schema: shape }) => `${system}\n${user}\n${JSON.stringify(shape)}`)
		.join('\n');
}

const public_ = <T extends object>(rows: readonly T[]) =>
	rows.map((row) => ({ ...row, visibility: 'shared' as const }));

/** The reads with one rule broken. */
const leaks = {
	notesOfTheAuthor: (reads) => ({
		notes: { listForContactVisibleTo: (_, id) => reads.notes.listForContactVisibleTo(AUTHOR, id) }
	}),
	giftsOfTheAuthor: (reads) => ({
		gifts: { listForContactVisibleTo: (_, id) => reads.gifts.listForContactVisibleTo(AUTHOR, id) }
	}),
	privateNotesAsShared: (reads) => ({
		notes: {
			listForContactVisibleTo: async (viewer, id) =>
				public_(await reads.notes.listForContactVisibleTo(viewer, id))
		}
	}),
	privateGiftsAsShared: (reads) => ({
		gifts: {
			listForContactVisibleTo: async (viewer, id) =>
				public_(await reads.gifts.listForContactVisibleTo(viewer, id))
		}
	}),
	privateNotesOfTheAuthorAsShared: (reads) => ({
		notes: {
			listForContactVisibleTo: async (_, id) =>
				public_(await reads.notes.listForContactVisibleTo(AUTHOR, id))
		}
	}),
	privateGiftsOfTheAuthorAsShared: (reads) => ({
		gifts: {
			listForContactVisibleTo: async (_, id) =>
				public_(await reads.gifts.listForContactVisibleTo(AUTHOR, id))
		}
	}),
	peopleOfTheAuthor: (reads) => ({
		directory: { listVisibleTo: () => reads.directory.listVisibleTo(AUTHOR) },
		facts: {
			recordedFacts: (_, id) => reads.facts.recordedFacts(AUTHOR, id),
			recordedPerson: (_, id) => reads.facts.recordedPerson(AUTHOR, id)
		}
	}),
	stockOfTheAuthor: (reads) => ({
		stock: {
			// The pieces kept from user 2 not counted, so the item looks free.
			listVisibleTo: async () =>
				(await reads.stock.listVisibleTo(AUTHOR)).map((read) => ({ ...read, assigned: 0 })),
			findVisibleTo: (_, id) => reads.stock.findVisibleTo(AUTHOR, id),
			piecesVisibleTo: (_, ids) => reads.stock.piecesVisibleTo(AUTHOR, ids)
		}
	}),
	stockOfAnotherHousehold: (reads) => ({
		stock: { ...reads.stock, listVisibleTo: () => reads.stock.listVisibleTo(VIEWERS.u3!) }
	}),
	nobodyIsAMember: () => ({ ownPeople: { membersOwnPeople: async () => [] } })
} satisfies Record<string, (reads: StockReadDeps) => Partial<StockReadDeps>>;

describe('what the model is told', () => {
	it.each<[string, RegExp, keyof typeof leaks]>([
		['another member’s private note', /other-private-note/, 'privateNotesOfTheAuthorAsShared'],
		['the member’s own private note', /own-private-note/, 'privateNotesAsShared'],
		['another member’s private idea', /other-private-idea/, 'privateGiftsOfTheAuthorAsShared'],
		['another member’s private gift', /other-private-given/, 'privateGiftsOfTheAuthorAsShared'],
		['the member’s own private idea', /own-private-idea/, 'privateGiftsAsShared'],
		['the member’s own private gift', /own-private-given/, 'privateGiftsAsShared'],
		['a group’s surprise kept from the member too', /\bpair\b/, 'giftsOfTheAuthor'],
		['another member’s private person', /Viktor/, 'peopleOfTheAuthor'],
		['another member’s private item', /other-private-item/, 'stockOfTheAuthor'],
		['an item that is all a surprise for the member', /surprise-item/, 'stockOfTheAuthor'],
		['another household’s item', /foreign-item/, 'stockOfAnotherHousehold'],
		['the member themselves as somebody to give to', /^P\d+: Nina\b/m, 'nobodyIsAMember']
	])('never holds %s', async (_, secret, leak) => {
		expect(await prompts()).not.toMatch(secret);
		const leaky = { ...deps.reads, ...leaks[leak](deps.reads) };
		expect(await prompts(leaky)).toMatch(secret);
	});

	it('holds what the member shares, under first names and without ids or ways to reach anybody', async () => {
		const told = await prompts();
		expect(told).toContain('Flies kites with @unknown and Nina, says …\n');
		expect(told).toContain('shared-idea');
		expect(told).toContain('shared-given');
		expect(told).toContain('shared-item');
		expect(told).toContain('friend of Nina');
		expect(told).toContain('school: 2nd grade');
		expect(told).toMatch(/^P\d+: Lea,/m);
		expect(told).not.toMatch(/Muster|Probst|Geheim|Eigen/);
		expect(told).not.toContain('044 555');
		expect(told).not.toMatch(/c-shared|st-shared|c-priv|user-[12]/);
	});

	it('is nothing at all for the member’s own person or an item they may not see', async () => {
		const input = { today: TODAY, language: 'en' as const, signal: new AbortController().signal };
		const own = await suggestForStock(deps, ASKING, { ...input, personId: 'c-self-u2' });
		const hidden = await suggestForStock(deps, ASKING, { ...input, stockId: 'st-surprise-u2' });
		expect([own, hidden]).toEqual([null, null]);
		expect(asked).toEqual([]);
	});
});

describe('what stays behind', () => {
	const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
		spyOn(console, level)
	);
	const written = [spyOn(process.stdout, 'write'), spyOn(process.stderr, 'write')];
	afterEach(() => [...spies, ...written].forEach((spy) => spy.mockClear()));

	const changes = () => db.$client.query('SELECT total_changes() AS n').get();

	it.each<[string, () => Promise<unknown>]>([
		['an answer', async () => ({ matches: [{ person: 'P1', item: 'S1', reason: 'Because.' }] })],
		['nonsense', async () => 'nonsense'],
		['a failure', () => Promise.reject(new Error('down'))]
	])('is neither a log line nor a row after %s', async (_, complete) => {
		const before = changes();
		const input = { today: TODAY, language: 'en' as const, signal: new AbortController().signal };
		await suggestForStock({ ...deps, model: { complete } }, ASKING, {
			...input,
			stockId: 'st-shared'
		}).catch(() => null);
		expect(changes()).toEqual(before);
		for (const spy of [...spies, ...written]) expect(spy).not.toHaveBeenCalled();
	});
});
