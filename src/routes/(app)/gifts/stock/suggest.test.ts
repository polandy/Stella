import { beforeEach, describe, expect, it } from 'bun:test';
import type { BunSQLiteDatabase } from 'drizzle-orm/bun-sqlite';
import { createTranslator } from '#lib/i18n/translate.js';
import * as schema from '#lib/server/db/schema/index.js';
import {
	AssistantAnswerUnreadableError,
	AssistantTimedOutError,
	AssistantUnreachableError,
	type CompletionRequest,
	type LanguageModel
} from '#lib/server/domain/assistant/ports.js';
import { fixedClock } from '#lib/server/domain/testing/clock.js';
import { sequentialIds } from '#lib/server/domain/testing/ids.js';
import { createServices, type AppServices } from '#lib/server/services/app-services.js';
import {
	answerOf,
	formOf,
	MEMBER,
	routeEvent,
	testConfig,
	testDb
} from '#lib/server/testing/index.js';
import { actions } from './+page.server';

// *Who could this suit?* and *Ask the assistant* at the edge: a read, and every failure as its status.

const t = createTranslator('en');
let db: BunSQLiteDatabase<typeof schema>;
let assistant: NonNullable<AppServices['assistant']>;
let asked: CompletionRequest[];

beforeEach(() => {
	const base = testDb();
	db = base.db;
	db.insert(schema.household).values({ id: MEMBER.householdId, name: 'H' }).run();
	db.insert(schema.user)
		.values({ id: MEMBER.id, householdId: MEMBER.householdId, email: 'm@x.test', name: 'M' })
		.run();
	const mine = { householdId: MEMBER.householdId, createdBy: MEMBER.id };
	db.insert(schema.contact)
		.values({ id: 'mia', ...mine, displayName: 'Mia', firstName: 'Mia' })
		.run();
	// A gift of any "last three years", so she is offered whatever day the test runs on.
	db.insert(schema.gift)
		.values({
			...{ id: 'scarf', contactId: 'mia', createdBy: MEMBER.id },
			...{ state: 'given', title: 'Scarf', givenOn: '2999-01-01' }
		})
		.run();
	db.insert(schema.giftStockItem)
		.values({ id: 'kite', ...mine, title: 'Kite', count: 1 })
		.run();
	assistant = createServices({
		config: testConfig({ assistant: { mode: 'demo' } }),
		db,
		sqlite: base.sqlite,
		clock: fixedClock(Date.UTC(2026, 11, 20, 9)),
		ids: sequentialIds(),
		version: '1.0.0'
	}).assistant!;
	asked = [];
});

const MATCH = { matches: [{ person: 'P1', item: 'S1', reason: 'Fits.', occasion: 'now' }] };
const post = (
	fields: Record<string, string>,
	{
		complete = async () => MATCH,
		locale = 'en' as const
	}: { complete?: LanguageModel['complete']; locale?: 'en' | 'de' } = {}
) => {
	const model: LanguageModel = {
		complete: (request) => {
			asked.push(request);
			return complete(request);
		}
	};
	const services = { assistant: { suggestDeps: { ...assistant.suggestDeps, model } } };
	return answerOf(actions.suggest(routeEvent({ services, locale, form: formOf(fields) })));
};
const failing = (error: Error) => ({ complete: () => Promise.reject(error) });

describe('suggest', () => {
	it('answers the cards for an item and for a person, and writes nothing', async () => {
		const suggestions = {
			cards: [
				{ contactId: 'mia', stockItemId: 'kite', reason: 'Fits.', occasion: 'now', on: null }
			],
			leftOut: 0
		};
		expect(await post({ stockItemId: 'kite' })).toEqual({ kind: 'data', data: { suggestions } });
		expect(await post({ contactId: 'mia' })).toMatchObject({
			kind: 'data',
			data: { suggestions: { cards: [{ contactId: 'mia', stockItemId: 'kite' }] } }
		});
		expect(db.select({ id: schema.gift.id }).from(schema.gift).all()).toEqual([{ id: 'scarf' }]);
	});

	it('asks for reasons in the member’s own language', async () => {
		await post({ stockItemId: 'kite' }, { locale: 'de' });
		expect(asked[0]!.user).toContain('in German');
	});

	it('says that an item is gone, and asks nobody', async () => {
		const gone = { kind: 'fail', status: 404, data: { assistantError: t('errors.stock.gone') } };
		expect(await post({ stockItemId: 'gone' })).toEqual(gone as never);
		expect(asked).toEqual([]);
	});

	it('refuses neither, both and a person who is not there', async () => {
		const refused: Record<string, string>[] = [
			{},
			{ stockItemId: 'kite', contactId: 'mia' },
			{ contactId: 'gone' }
		];
		for (const fields of refused) expect(await post(fields)).toMatchObject({ kind: 'error' });
		expect(asked).toEqual([]);
	});

	it('answers 503 for a model out of reach or too slow and 502 for an answer nobody can read', async () => {
		const said = async (error: Error) => post({ stockItemId: 'kite' }, failing(error));
		expect(await said(new AssistantUnreachableError('refused'))).toEqual({
			kind: 'fail',
			status: 503,
			data: { assistantError: t('assistant.error.unreachable') }
		});
		expect(await said(new AssistantTimedOutError())).toEqual({
			kind: 'fail',
			status: 503,
			data: { assistantError: t('assistant.error.timedOut') }
		});
		expect(await said(new AssistantAnswerUnreadableError())).toEqual({
			kind: 'fail',
			status: 502,
			data: { assistantError: t('assistant.error.unreadable') }
		});
	});

	it('is not there without an assistant', async () => {
		const run = actions.suggest(
			routeEvent({ services: { assistant: null }, form: formOf({ stockItemId: 'kite' }) })
		);
		expect(await answerOf(run)).toMatchObject({ kind: 'error', status: 404 });
	});
});
