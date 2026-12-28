import { describe, expect, it, spyOn } from 'bun:test';
import { whenSaveIsOver, whileSaving, type SaveLocks } from './save-locks';

/** One holder a name, the rest in turn; an aborted wait rejects, as in the browser. */
function fakeLocks(): SaveLocks {
	const last = new Map<string, Promise<unknown>>();
	return {
		request(name, { signal }, whileHeld) {
			const turn = (last.get(name) ?? Promise.resolve()).then(() => {
				signal?.throwIfAborted();
				return whileHeld();
			});
			last.set(
				name,
				turn.catch(() => {})
			);
			return turn;
		}
	};
}

const refusing: SaveLocks = { request: () => Promise.reject(new Error('no locks here')) };

/** A save the test ends by hand. */
function runningSave() {
	const { promise, resolve } = Promise.withResolvers<string>();
	return { save: () => promise, end: () => resolve('saved') };
}

describe('a save under its lock', () => {
	it('is over for others only once it has ended', async () => {
		const locks = fakeLocks();
		const { save, end } = runningSave();
		const seen: string[] = [];
		const saved = whileSaving(locks, 'a', save).then((result) => seen.push(result));
		const waited = whenSaveIsOver(locks, 'a', new AbortController().signal, () =>
			seen.push('over')
		);
		await whenSaveIsOver(locks, 'b', new AbortController().signal, () => seen.push('other over'));
		expect(seen).toEqual(['other over']);
		end();
		await Promise.all([saved, waited]);
		expect(seen.toSorted()).toEqual(['other over', 'over', 'saved']);
	});

	it('is over at once when nobody runs it any more', async () => {
		const seen: string[] = [];
		await whenSaveIsOver(fakeLocks(), 'a', new AbortController().signal, () => seen.push('over'));
		expect(seen).toEqual(['over']);
	});

	it('tells nobody who has stopped waiting, and says nothing about it', async () => {
		const logged = spyOn(console, 'error').mockImplementation(() => {});
		const locks = fakeLocks();
		const { save, end } = runningSave();
		const left = new AbortController();
		const seen: string[] = [];
		const saved = whileSaving(locks, 'a', save);
		const waited = whenSaveIsOver(locks, 'a', left.signal, () => seen.push('over'));
		left.abort();
		end();
		await Promise.all([saved, waited]);
		expect(seen).toEqual([]);
		expect(logged).not.toHaveBeenCalled();
		logged.mockRestore();
	});

	it('fails with the save’s own error, run once', async () => {
		let runs = 0;
		const failing = async () => {
			runs += 1;
			throw new Error('storage blocked');
		};
		await expect(whileSaving(fakeLocks(), 'a', failing)).rejects.toThrow('storage blocked');
		expect(runs).toBe(1);
	});

	it('runs all the same without locks, and then nobody can wait for it', async () => {
		const logged = spyOn(console, 'error').mockImplementation(() => {});
		for (const locks of [undefined, refusing]) {
			const seen: string[] = [];
			expect(await whileSaving(locks, 'a', async () => 'saved')).toBe('saved');
			await whenSaveIsOver(locks, 'a', new AbortController().signal, () => seen.push('over'));
			expect(seen).toEqual(['over']);
		}
		expect(logged).toHaveBeenCalledTimes(1);
		logged.mockRestore();
	});
});
