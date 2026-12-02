/// <reference lib="webworker" />

import { memberAnnounced, sessionEnded, type DeviceStorage } from '#lib/pwa/member-session.js';
import { clearShares } from '#lib/pwa/share-store.js';
import { purgeCaches } from './strategies';

// The member the device is bound to lives in IndexedDB, as the worker is stopped and started at the browser's will.

const DATABASE = 'stella-session';
const STORE = 'session';
const KEY = 'member';

function open(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DATABASE, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

async function inStore<T>(
	mode: IDBTransactionMode,
	work: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
	const db = await open();
	try {
		return await new Promise<T>((resolve, reject) => {
			const tx = db.transaction(STORE, mode);
			const request = work(tx.objectStore(STORE));
			tx.oncomplete = () => resolve(request.result);
			tx.onerror = () => reject(tx.error);
			tx.onabort = () => reject(tx.error);
		});
	} finally {
		db.close();
	}
}

const storage: DeviceStorage = {
	boundMember: async () => {
		const id = await inStore('readonly', (store) => store.get(KEY));
		return typeof id === 'string' ? id : null;
	},
	bindMember: async (memberId) => {
		await inStore('readwrite', (store) =>
			memberId === null ? store.delete(KEY) : store.put(memberId, KEY)
		);
	},
	// The outbox stays: its items carry a member id and another member never sees them (docs/dev/02 §2.18.1).
	emptyDevice: async () => {
		await Promise.all([purgeCaches(), clearShares()]);
	}
};

/** A page announced the signed-in member. */
export const bindMember = (memberId: string): Promise<void> => memberAnnounced(storage, memberId);

/** Sign-out or a refused session: empty the device and forget the member. */
export const endSession = (): Promise<void> => sessionEnded(storage);
