import type { OutboxItem } from './outbox';
import { migrateOutbox } from './outbox-schema';

// The whole outbox is one IndexedDB record (survives storage pressure, holds Blobs); store plain data via `$state.snapshot`, never a Svelte proxy.

const DATABASE = 'stella-outbox';
const STORE = 'outbox';
const KEY = 'items';

function open(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(DATABASE, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STORE);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

/** Every item on the device, whoever's it is. */
export async function readOutbox(): Promise<OutboxItem[]> {
	const db = await open();
	try {
		return await new Promise((resolve, reject) => {
			const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
			request.onsuccess = () =>
				resolve(migrateOutbox((request.result as unknown[] | undefined) ?? []));
			request.onerror = () => reject(request.error);
		});
	} finally {
		db.close();
	}
}

/** Change the list in one read-write transaction, serialised across tabs so none loses another's; `change` must not await; resolves once durable. */
export async function updateOutbox(
	change: (items: OutboxItem[]) => OutboxItem[]
): Promise<OutboxItem[]> {
	const db = await open();
	try {
		return await new Promise((resolve, reject) => {
			const tx = db.transaction(STORE, 'readwrite');
			const store = tx.objectStore(STORE);
			let written: OutboxItem[] = [];
			const read = store.get(KEY);
			read.onsuccess = () => {
				written = change(migrateOutbox((read.result as unknown[] | undefined) ?? []));
				store.put(written, KEY);
			};
			tx.oncomplete = () => resolve(written);
			tx.onerror = () => reject(tx.error);
			tx.onabort = () => reject(tx.error);
		});
	} finally {
		db.close();
	}
}
