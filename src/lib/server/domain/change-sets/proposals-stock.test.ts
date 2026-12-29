import { beforeEach, describe, expect, it } from 'bun:test';
import { createDrizzleProposalRepository } from '../../db/change-set-repository';
import { createDrizzleEntryImmichPhotoReads } from '../../db/entry-immich-photos';
import { createDrizzleJournalPhotoReads } from '../../db/journal-photo-reads';
import { createDrizzleJournalRepository } from '../../db/journal-repository';
import { createDrizzleOwnPersonReads } from '../../db/own-person-reads';
import * as schema from '../../db/schema';
import { ulidGenerator } from '../../id';
import { createTranslator } from '../../../i18n/translate';
import { createServices } from '../../services/app-services';
import { changeSetDb } from '../testing/change-set-db';
import { confirmChanges, proposeChanges, undoChanges, type ProposalDeps } from './proposals';

// `stock_add` with a code and a description (docs/dev/02 §2.28.14, §2.25.17).

const actor = { userId: 'u1', householdId: 'h1', locale: 'en' as 'en' | 'de' };
const today = '2026-12-23';
const t = createTranslator('en');
const CODE = '4002051741938';

let world: ReturnType<typeof changeSetDb>;
let deps: ProposalDeps;
beforeEach(() => {
	world = changeSetDb(createServices);
	deps = {
		proposals: createDrizzleProposalRepository(world.db),
		changeSets: world.deps,
		ownPeople: createDrizzleOwnPersonReads(world.db),
		moments: {
			journal: createDrizzleJournalRepository(world.db, ulidGenerator),
			photos: createDrizzleJournalPhotoReads(world.db),
			immichPhotos: createDrizzleEntryImmichPhotoReads(world.db)
		},
		ids: ulidGenerator
	};
});

const add = (key: string, more: object = {}) => ({
	key,
	action: 'stock_add',
	text: 'Kite',
	...more
});
const stored = () => world.db.select().from(schema.giftStockItem).all();

async function propose(changes: object[], as = actor) {
	const answer = await proposeChanges(deps, as, { changes }, today);
	if ('error' in answer) throw new Error(answer.error);
	return answer;
}
async function both(changes: { key: string }[]) {
	const proposed = await propose(changes);
	const keep = changes.map((one) => one.key);
	const confirmed = await confirmChanges(
		deps,
		actor,
		{ proposalId: proposed.proposalId, keep },
		today
	);
	if (!('changeSetId' in confirmed)) throw new Error(JSON.stringify(confirmed));
	return { proposed, changeSetId: String(confirmed.changeSetId), confirmed };
}

describe('stock_add with a code and a description', () => {
	it('shows and stores both, the code as it is kept', async () => {
		const { proposed } = await both([
			add('a', { ean: ' 4 002051 741938 ', description: ' A red kite. ' })
		]);
		expect(proposed.changes[0]?.fields).toEqual([
			{ name: 'title', before: null, after: 'Kite' },
			{ name: 'count', before: null, after: '1' },
			{ name: 'code', before: null, after: CODE },
			{ name: 'description', before: null, after: 'A red kite.' }
		]);
		expect(proposed.changes[0]?.effects).toEqual([]);
		expect(stored().map((one) => [one.ean, one.description])).toEqual([[CODE, 'A red kite.']]);
	});

	it('stores null for both when neither is given', async () => {
		await both([add('a')]);
		expect(stored().map((one) => [one.ean, one.description])).toEqual([[null, null]]);
	});

	it.each([
		['a wrong check digit', { ean: '4002051741939' }, t('errors.stock.badCode')],
		['no code at all', { ean: '12345' }, t('errors.stock.badCodeShape')],
		[
			'a description of 601 characters',
			{ description: 'x'.repeat(601) },
			t('errors.stock.longDescription', { max: 600 })
		]
	])('refuses the proposal for %s', async (_, more, sentence) => {
		const answer = await proposeChanges(deps, actor, { changes: [add('a', more)] }, today);
		expect(answer).toEqual({ error: `Change a: ${sentence}` });
		expect(stored()).toEqual([]);
	});

	it('takes a description of 600 characters', async () => {
		await both([add('a', { description: 'x'.repeat(600) })]);
		expect(stored()[0]?.description).toHaveLength(600);
	});

	it('shows a second add of the same code as an addition that raises, and undo lowers it', async () => {
		await both([add('a', { ean: CODE, place: 'Attic' })]);
		const second = await both([add('b', { ean: CODE, text: 'Another name', count: 1 })]);
		expect(second.proposed.changes[0]).toMatchObject({
			risk: 'adds',
			effects: [{ type: 'raises', sentence: 'One more of “Kite” · Attic' }]
		});
		expect(second.confirmed).toMatchObject({ unchanged: [] });
		expect(stored().map((one) => [one.title, one.count])).toEqual([['Kite', 2]]);
		await undoChanges(deps, actor, { changeSetId: second.changeSetId });
		expect(stored().map((one) => one.count)).toEqual([1]);
	});

	it('says how many more, in the member’s language', async () => {
		await both([add('a', { ean: CODE })]);
		const german = await propose([add('b', { ean: CODE, count: 3 })], {
			...actor,
			locale: 'de'
		});
		expect(german.changes[0]?.effects).toEqual([
			{ type: 'raises', sentence: '3 weitere von „Kite“' }
		]);
	});

	it('counts the same code twice in one proposal, taken back in one step', async () => {
		const { changeSetId } = await both([add('a', { ean: CODE }), add('b', { ean: CODE })]);
		expect(stored().map((one) => one.count)).toEqual([2]);
		await undoChanges(deps, actor, { changeSetId });
		expect(stored()).toEqual([]);
	});

	it('refuses a raise past 99 pieces when proposed, not at confirmation', async () => {
		await both([add('a', { ean: CODE, count: 98 })]);
		const answer = await proposeChanges(
			deps,
			actor,
			{ changes: [add('b', { ean: CODE, count: 2 })] },
			today
		);
		expect(answer).toEqual({ error: `Change b: ${t('errors.stock.badCount', { max: 99 })}` });
		const fits = await propose([add('c', { ean: CODE, count: 1 })]);
		expect(fits.changes[0]?.effects).toHaveLength(1);
	});

	it('is stale when the item to raise appeared since the proposal, and the new one says so', async () => {
		const early = await propose([add('a', { ean: CODE })]);
		expect(early.changes[0]?.effects).toEqual([]);
		await both([add('b', { ean: CODE })]);
		const answer = await confirmChanges(
			deps,
			actor,
			{ proposalId: early.proposalId, keep: ['a'] },
			today
		);
		expect(answer).toMatchObject({
			stale: [{ key: 'a', current: '1' }],
			proposal: { changes: [{ effects: [{ type: 'raises', sentence: 'One more of “Kite”' }] }] }
		});
		expect(stored().map((one) => one.count)).toEqual([1]);
	});

	it('does not speak of a raise for another visibility’s item with the code', async () => {
		await both([add('a', { ean: CODE, visibility: 'private' })]);
		const shared = await propose([add('b', { ean: CODE })]);
		expect(shared.changes[0]?.effects).toEqual([]);
	});
});
