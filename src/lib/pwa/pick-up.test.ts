import { describe, expect, it } from 'bun:test';
import { pickUpOnce } from './pick-up';

// What a closed app left is picked up once; a device store that does not open is asked again at the next access, never by a timer.

describe('pickUpOnce', () => {
	it('runs once, however often it is asked for', async () => {
		let runs = 0;
		const pickUp = pickUpOnce(async () => void runs++);
		await pickUp();
		await pickUp();
		expect(runs).toBe(1);
	});

	it('is shared by everyone who asks while it runs', async () => {
		let runs = 0;
		const opened = Promise.withResolvers<void>();
		const pickUp = pickUpOnce(() => {
			runs++;
			return opened.promise;
		});
		const both = Promise.all([pickUp(), pickUp()]);
		opened.resolve();
		await both;
		expect(runs).toBe(1);
	});

	it('tells whoever asked that it failed, and runs again when asked again', async () => {
		let runs = 0;
		const pickUp = pickUpOnce(async () => {
			if (++runs === 1) throw new Error('The store did not open');
		});
		await expect(pickUp()).rejects.toThrow('The store did not open');
		expect(runs).toBe(1);
		await pickUp();
		await pickUp();
		expect(runs).toBe(2);
	});
});
