import { describe, expect, it } from 'bun:test';
import { recentlyOpened, type RecentStorage } from './recently-opened';

// The people each member opened last, kept by this browser for the finder (docs/dev/02 §2.9).

function memoryStorage(stored?: string): RecentStorage {
	const entries = new Map<string, string>();
	if (stored !== undefined) entries.set('stella:recent-people:andy', stored);
	return {
		getItem: (key) => entries.get(key) ?? null,
		setItem: (key, value) => void entries.set(key, value)
	};
}

const blocked: RecentStorage = {
	getItem: () => {
		throw new Error('SecurityError');
	},
	setItem: () => {
		throw new Error('SecurityError');
	}
};

function openedInTurn(storage: RecentStorage, ...ids: string[]): string[] {
	const recent = recentlyOpened(storage, 'andy');
	for (const id of ids) recent.opened(id);
	return recent.read();
}

describe('recentlyOpened', () => {
	it('the last opened person is first', () => {
		expect(openedInTurn(memoryStorage(), 'lena', 'oma')).toEqual(['oma', 'lena']);
	});

	it('opening one twice keeps one entry', () => {
		expect(openedInTurn(memoryStorage(), 'lena', 'oma', 'lena')).toEqual(['lena', 'oma']);
	});

	it('the sixth pushes the oldest out', () => {
		expect(openedInTurn(memoryStorage(), 'a', 'b', 'c', 'd', 'e', 'f')).toEqual([
			'f',
			'e',
			'd',
			'c',
			'b'
		]);
	});

	it('members do not share a list', () => {
		const storage = memoryStorage();
		recentlyOpened(storage, 'andy').opened('lena');
		expect(recentlyOpened(storage, 'sandra').read()).toEqual([]);
		expect(recentlyOpened(storage, 'andy').read()).toEqual(['lena']);
	});

	it('a broken stored value reads as empty', () => {
		for (const stored of ['not json', '{"lena":1}', '"lena"', '[1,2]', '["lena",null]', 'null']) {
			expect(recentlyOpened(memoryStorage(stored), 'andy').read()).toEqual([]);
		}
		expect(openedInTurn(memoryStorage('not json'), 'lena')).toEqual(['lena']);
	});

	it('a storage that throws reads as empty and does not throw on opened', () => {
		const recent = recentlyOpened(blocked, 'andy');
		expect(recent.read()).toEqual([]);
		expect(() => recent.opened('lena')).not.toThrow();
	});
});
