import { describe, expect, it } from 'bun:test';
import { clockFrom } from './clock';

describe('clockFrom', () => {
	it('follows the host clock without a fixed instant', () => {
		const before = Date.now();
		const read = clockFrom(undefined).now();
		expect(read).toBeGreaterThanOrEqual(before);
		expect(read).toBeLessThanOrEqual(Date.now());
	});

	it('treats an empty value as unset', () => {
		expect(clockFrom('').now()).toBeGreaterThan(Date.UTC(2020, 0, 1));
	});

	it('starts at the fixed instant and runs on from there', () => {
		const before = Date.now();
		const clock = clockFrom('2050-06-15T12:00:00Z');
		const first = clock.now();
		expect(first).toBeGreaterThanOrEqual(Date.UTC(2050, 5, 15, 12));
		expect(first - Date.UTC(2050, 5, 15, 12)).toBeLessThanOrEqual(Date.now() - before);
		expect(clock.now()).toBeGreaterThanOrEqual(first);
	});

	it('refuses a value that is no date', () => {
		expect(() => clockFrom('tomorrow')).toThrow('STELLA_FIXED_NOW must be an ISO date-time');
	});
});
