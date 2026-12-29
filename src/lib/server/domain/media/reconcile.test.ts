import { unexpectedLog } from '../testing';
import { describe, expect, it } from 'bun:test';
import { ORPHAN_GRACE_MS, reconcileMedia, type StoredFile } from './reconcile';

const NOW = Date.UTC(2026, 11, 3, 12);

function run(files: StoredFile[], referenced: string[]) {
	const removed: string[] = [];
	const report = reconcileMedia({
		clock: { now: () => NOW },
		files: async () => files,
		referencedKeys: async () => referenced,
		remove: async (key) => void removed.push(key),
		log: unexpectedLog
	});
	return report.then((r) => ({ ...r, deleted: removed }));
}

const file = (key: string, ageMs: number): StoredFile => ({ key, modifiedAt: NOW - ageMs });

describe('reconcileMedia', () => {
	it('deletes an unreferenced file older than a day and keeps a referenced one', async () => {
		const result = await run(
			[file('a.jpg', 2 * ORPHAN_GRACE_MS), file('b.jpg', 2 * ORPHAN_GRACE_MS)],
			['a.jpg']
		);
		expect(result).toEqual({
			removed: ['b.jpg'],
			missing: [],
			heldBack: false,
			deleted: ['b.jpg']
		});
	});

	it('keeps an unreferenced file that is exactly a day old or younger', async () => {
		const result = await run(
			[file('on-line.jpg', ORPHAN_GRACE_MS), file('fresh.jpg', 1000), file('kept.jpg', 9)],
			['kept.jpg']
		);
		expect(result).toEqual({ removed: [], missing: [], heldBack: false, deleted: [] });
	});

	it('deletes one just past the day', async () => {
		const result = await run(
			[file('x.jpg', ORPHAN_GRACE_MS + 1), file('kept.jpg', 9)],
			['kept.jpg']
		);
		expect(result.deleted).toEqual(['x.jpg']);
	});

	it('reports a row without a file and deletes nothing for it', async () => {
		const result = await run([file('a.jpg', 2 * ORPHAN_GRACE_MS)], ['a.jpg', 'gone_thumb.jpg']);
		expect(result).toEqual({
			removed: [],
			missing: ['gone_thumb.jpg'],
			heldBack: false,
			deleted: []
		});
	});

	it('reports a key used by two rows once', async () => {
		const result = await run([], ['gone.jpg', 'gone.jpg']);
		expect(result.missing).toEqual(['gone.jpg']);
	});

	it('goes on past a file it cannot delete, logging it and counting only what went', async () => {
		const logged: unknown[][] = [];
		const deleted: string[] = [];
		const cause = new Error('EACCES');
		const report = await reconcileMedia({
			clock: { now: () => NOW },
			files: async () =>
				['a.jpg', 'b.jpg', 'c.jpg', 'kept.jpg'].map((key) => file(key, 2 * ORPHAN_GRACE_MS)),
			referencedKeys: async () => ['kept.jpg'],
			remove: async (key) => {
				if (key === 'b.jpg') throw cause;
				deleted.push(key);
			},
			log: { error: (...line) => void logged.push(line) }
		});

		expect(deleted).toEqual(['a.jpg', 'c.jpg']);
		expect(report.removed).toEqual(['a.jpg', 'c.jpg']);
		expect(logged).toEqual([['deleting a media file failed', { file: 'b.jpg' }, cause]]);
	});

	it('does nothing on an empty directory and no rows', async () => {
		expect(await run([], [])).toEqual({ removed: [], missing: [], heldBack: false, deleted: [] });
	});

	it('deletes nothing and says so when no row names a file but files exist', async () => {
		const result = await run(
			[file('a.jpg', 2 * ORPHAN_GRACE_MS), file('b.jpg', 2 * ORPHAN_GRACE_MS)],
			[]
		);
		expect(result).toEqual({ removed: [], missing: [], heldBack: true, deleted: [] });
	});
});
