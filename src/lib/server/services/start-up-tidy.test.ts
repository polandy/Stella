import { describe, expect, it } from 'bun:test';
import { createLogger } from '../log/logger';
import { tidyAtStart } from './start-up-tidy';

function run(deps: {
	pruneReceipts: () => Promise<number>;
	reconcileMedia: () => ReturnType<Parameters<typeof tidyAtStart>[0]['reconcileMedia']>;
}) {
	const lines: string[] = [];
	const log = createLogger(
		{ format: 'text', level: 'info' },
		{ write: (_l, line) => void lines.push(line) }
	);
	return tidyAtStart({ ...deps, log }).then(() => lines);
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

	it('says nothing when there is nothing to do', async () => {
		expect(await run({ pruneReceipts: async () => 0, reconcileMedia: async () => report })).toEqual(
			[]
		);
	});
});
