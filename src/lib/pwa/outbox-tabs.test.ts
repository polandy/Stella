import { describe, expect, it } from 'bun:test';
import { claimTab, openTabs, tabClosed } from './outbox-tabs';

/** The part of the browser's lock manager in use: one holder a name, the rest wait their turn. */
function fakeLocks() {
	const held = new Map<string, () => void>();
	const waiting = new Map<string, (() => void)[]>();
	const next = (name: string) => {
		held.delete(name);
		waiting.get(name)?.shift()?.();
	};
	const locks = {
		request: (name: string, work: () => Promise<unknown> | undefined) =>
			new Promise<void>((resolve) => {
				const grant = () => {
					held.set(name, () => next(name));
					void Promise.resolve(work()).then(() => {
						next(name);
						resolve();
					});
				};
				if (!held.has(name)) return grant();
				waiting.set(name, [...(waiting.get(name) ?? []), grant]);
			}),
		query: async () => ({ held: [...held.keys()].map((name) => ({ name })), pending: [] })
	} as unknown as LockManager;
	/** The browser drops a closed tab's locks. */
	const close = () => [...held.values()].forEach((drop) => drop());
	return { locks, close };
}

describe('which tabs are open', () => {
	it('names a tab from its claim on, and no lock of anybody else', async () => {
		const { locks } = fakeLocks();
		void locks.request('something else', () => new Promise(() => {}));
		expect(await openTabs(locks)).toEqual(new Set());
		await claimTab(locks, 'tab-a');
		expect(await openTabs(locks)).toEqual(new Set(['tab-a']));
	});

	it('tells when a tab has closed, not before', async () => {
		const { locks, close } = fakeLocks();
		await claimTab(locks, 'tab-a');
		const seen: string[] = [];
		const closed = tabClosed(locks, 'tab-a').then(() => seen.push('closed'));
		await openTabs(locks);
		expect(seen).toEqual([]);
		close();
		await closed;
		expect(seen).toEqual(['closed']);
	});

	it('knows of none in a browser without locks', async () => {
		await claimTab(undefined, 'tab-a');
		expect(await openTabs(undefined)).toEqual(new Set());
	});
});
