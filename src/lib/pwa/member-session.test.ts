import { describe, expect, it } from 'bun:test';
import { memberAnnounced, sessionEnded, type DeviceStorage } from './member-session';

function device(bound: string | null) {
	const log: string[] = [];
	let current = bound;
	const storage: DeviceStorage = {
		boundMember: async () => current,
		bindMember: async (id) => {
			log.push(`bind:${id}`);
			current = id;
		},
		emptyDevice: async () => {
			log.push('empty');
		}
	};
	return { storage, log, bound: () => current };
}

describe('a member announced', () => {
	it('binds a fresh device without emptying it', async () => {
		const d = device(null);
		await memberAnnounced(d.storage, 'm1');
		expect(d.log).toEqual(['bind:m1']);
	});

	it('leaves the device alone for the same member', async () => {
		const d = device('m1');
		await memberAnnounced(d.storage, 'm1');
		expect(d.log).toEqual([]);
	});

	it('empties the device before binding another member', async () => {
		const d = device('m1');
		await memberAnnounced(d.storage, 'm2');
		expect(d.log).toEqual(['empty', 'bind:m2']);
		expect(d.bound()).toBe('m2');
	});
});

describe('a session that ended or was refused', () => {
	it('empties the device and unbinds it, for an expired session or a removed member alike', async () => {
		const d = device('m1');
		await sessionEnded(d.storage);
		expect(d.log).toEqual(['empty', 'bind:null']);
		expect(d.bound()).toBeNull();
	});

	it('lets the next member bind without a second purge', async () => {
		const d = device('m1');
		await sessionEnded(d.storage);
		await memberAnnounced(d.storage, 'm2');
		expect(d.log).toEqual(['empty', 'bind:null', 'bind:m2']);
	});
});
