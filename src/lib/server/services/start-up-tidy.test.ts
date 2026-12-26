import { describe, expect, it } from 'bun:test';
import {
	createDrizzleChangeSetRepository,
	createDrizzleProposalRepository
} from '../db/change-set-repository';
import * as schema from '../db/schema';
import { createLogger } from '../log/logger';
import { testDb } from '../testing/test-db';
import { testConfig } from '../testing/test-config';
import { createServices } from './app-services';
import { tidyAtStart } from './start-up-tidy';

function run(deps: {
	pruneReceipts: () => Promise<number>;
	pruneChangeSets?: () => Promise<number>;
	pruneProposals?: () => Promise<number>;
	reconcileMedia: () => ReturnType<Parameters<typeof tidyAtStart>[0]['reconcileMedia']>;
}) {
	const lines: string[] = [];
	const log = createLogger(
		{ format: 'text', level: 'info' },
		{ write: (_l, line) => void lines.push(line) }
	);
	return tidyAtStart({
		pruneChangeSets: async () => 0,
		pruneProposals: async () => 0,
		...deps,
		log
	}).then(() => lines);
}

const report = { removed: [], missing: [], heldBack: false };

describe('tidyAtStart', () => {
	it('still reconciles when pruning fails, and logs the failure', async () => {
		let reconciled = false;
		const lines = await run({
			pruneReceipts: async () => {
				throw new Error('locked');
			},
			reconcileMedia: async () => ((reconciled = true), report)
		});
		expect(reconciled).toBe(true);
		expect(lines).toEqual(['[error] pruning command receipts failed']);
	});

	it('logs a failed reconcile without throwing', async () => {
		const lines = await run({
			pruneReceipts: async () => 0,
			reconcileMedia: async () => {
				throw new Error('disk');
			}
		});
		expect(lines).toEqual(['[error] reconciling media failed']);
	});

	it('logs every removed key, the rows without a file and a held-back delete', async () => {
		const lines = await run({
			pruneReceipts: async () => 3,
			reconcileMedia: async () => ({
				removed: ['a.jpg', 'b.jpg'],
				missing: ['c.jpg'],
				heldBack: true
			})
		});
		expect(lines).toEqual([
			'[info] pruned command receipts count=3',
			'[info] removed unused media file key=a.jpg',
			'[info] removed unused media file key=b.jpg',
			'[warn] media files kept: no photo row names any, is this the right database?',
			'[warn] rows without a media file count=1 first=c.jpg'
		]);
	});

	it('a day-old set is gone after the tidy', async () => {
		const day = 24 * 60 * 60 * 1000;
		const now = Date.UTC(2026, 9, 8, 9);
		const { db, sqlite } = testDb();
		db.insert(schema.household).values({ id: 'h', name: 'H' }).run();
		db.insert(schema.user)
			.values({ id: 'u', householdId: 'h', email: 'u@x.test', name: 'U' })
			.run();
		const sets = createDrizzleChangeSetRepository(db);
		const made = (id: string, createdAt: number) =>
			sets.insert({ id, householdId: 'h', memberId: 'u', createdAt, inverse: [], undoneAt: null });
		await made('day-old', now - day - 1);
		await made('recent', now - day + 1);
		const { offline } = createServices({
			config: {
				...testConfig(),
				immich: null,
				nextcloud: null,
				assistant: null,
				mediaDir: '/nonexistent/stella-media'
			},
			db,
			sqlite,
			clock: { now: () => now },
			ids: { next: () => 'id' },
			version: '1.0.0'
		});

		const lines = await run({
			pruneReceipts: async () => 0,
			pruneChangeSets: offline.pruneChangeSets,
			reconcileMedia: async () => report
		});

		expect(lines).toEqual(['[info] pruned change sets count=1']);
		expect(await sets.find('h', 'day-old')).toBeNull();
		expect(await sets.find('h', 'recent')).not.toBeNull();
	});

	it('a failing prune of change sets is logged and the other steps still run', async () => {
		const ran: string[] = [];
		const lines = await run({
			pruneReceipts: async () => (ran.push('receipts'), 0),
			pruneChangeSets: async () => {
				throw new Error('locked');
			},
			reconcileMedia: async () => (ran.push('media'), report)
		});
		expect(ran).toEqual(['receipts', 'media']);
		expect(lines).toEqual(['[error] pruning change sets failed']);
	});

	it('an expired proposal is gone after the tidy, an open one stays', async () => {
		const now = Date.UTC(2026, 9, 8, 9);
		const { db, sqlite } = testDb();
		db.insert(schema.household).values({ id: 'h', name: 'H' }).run();
		db.insert(schema.user)
			.values({ id: 'u', householdId: 'h', email: 'u@x.test', name: 'U' })
			.run();
		const proposals = createDrizzleProposalRepository(db);
		const made = (id: string, expiresAt: number) =>
			proposals.insert({
				...{ id, householdId: 'h', memberId: 'u', createdAt: expiresAt - 600_000, expiresAt },
				...{ changes: [], items: [], result: null }
			});
		await made('expired', now - 1);
		await made('open', now + 1);
		const { changeSets } = createServices({
			config: { ...testConfig(), immich: null, nextcloud: null, assistant: null },
			db,
			sqlite,
			clock: { now: () => now },
			ids: { next: () => 'id' },
			version: '1.0.0'
		});
		const lines = await run({
			pruneReceipts: async () => 0,
			pruneProposals: changeSets.pruneProposals,
			reconcileMedia: async () => report
		});
		expect(lines).toEqual(['[info] pruned change proposals count=1']);
		expect(await proposals.find('h', 'expired')).toBeNull();
		expect(await proposals.find('h', 'open')).not.toBeNull();
	});

	it('a failing prune of proposals is logged and the other steps still run', async () => {
		const ran: string[] = [];
		const lines = await run({
			pruneReceipts: async () => (ran.push('receipts'), 0),
			pruneProposals: async () => {
				throw new Error('locked');
			},
			reconcileMedia: async () => (ran.push('media'), report)
		});
		expect(ran).toEqual(['receipts', 'media']);
		expect(lines).toEqual(['[error] pruning change proposals failed']);
	});

	it('says nothing when there is nothing to do', async () => {
		expect(await run({ pruneReceipts: async () => 0, reconcileMedia: async () => report })).toEqual(
			[]
		);
	});
});
