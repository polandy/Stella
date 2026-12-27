import { describe, expect, it } from 'bun:test';
import type { Standing } from './reachability';
import { standingTracker } from './standing-tracker';

function tracker() {
	const told: Standing[] = [];
	return { told, ...standingTracker((now) => told.push(now)) };
}

describe('where things stand', () => {
	it('tells every change as it happens, and none twice', () => {
		const at = tracker();
		at.note('signIn');
		at.note('signIn');
		at.note('reachable');
		expect(at.told).toEqual(['signIn', 'reachable']);
		expect(at.current()).toBe('reachable');
	});

	it('is not taken back by an answer asked for before the sign-in was wanted', () => {
		const at = tracker();
		const page = at.mark();
		at.answered(at.mark(), 'signIn');
		at.answered(page, 'reachable');
		expect(at.current()).toBe('signIn');
		expect(at.told).toEqual(['signIn']);
	});

	it('is taken back by an answer asked for afterwards', () => {
		const at = tracker();
		at.answered(at.mark(), 'signIn');
		at.answered(at.mark(), 'reachable');
		expect(at.current()).toBe('reachable');
	});

	it('keeps the newest wish for a sign-in when an older one arrives late', () => {
		const at = tracker();
		const first = at.mark();
		const between = at.mark();
		at.answered(at.mark(), 'signIn');
		at.answered(first, 'signIn');
		at.answered(between, 'reachable');
		expect(at.current()).toBe('signIn');
	});

	it('takes answers in any order while no sign-in is wanted', () => {
		const at = tracker();
		const first = at.mark();
		at.note('offline');
		at.answered(at.mark(), 'reachable');
		at.note('offline');
		at.answered(first, 'reachable');
		expect(at.current()).toBe('reachable');
	});

	it('takes nothing asked for before the device lost its network', () => {
		const at = tracker();
		const before = at.mark();
		at.drop();
		expect(at.current()).toBe('offline');
		at.answered(before, 'reachable');
		at.answered(before, 'signIn');
		expect(at.current()).toBe('offline');
		at.answered(at.mark(), 'reachable');
		expect(at.current()).toBe('reachable');
	});
});
