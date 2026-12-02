import { bindingFor } from './member-binding';

// The worker's two ways to empty the device, over injected storage so both are testable without a browser.

export interface DeviceStorage {
	/** The member the device is bound to, or null. */
	boundMember(): Promise<string | null>;
	bindMember(memberId: string | null): Promise<void>;
	/** Delete the kept pages and every IndexedDB record that is not member-tagged. */
	emptyDevice(): Promise<void>;
}

/** A page announced `memberId`: bind a fresh device, empty it first when it was another member's. */
export async function memberAnnounced(storage: DeviceStorage, memberId: string): Promise<void> {
	const action = bindingFor(await storage.boundMember(), memberId);
	if (action === 'keep') return;
	if (action === 'purge') await storage.emptyDevice();
	await storage.bindMember(memberId);
}

/** The session ended or Stella refused it: nothing kept stays, and the next member binds anew. */
export async function sessionEnded(storage: DeviceStorage): Promise<void> {
	await storage.emptyDevice();
	await storage.bindMember(null);
}
