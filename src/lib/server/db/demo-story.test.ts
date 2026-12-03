import { describe, expect, it } from 'bun:test';
import { dayBefore } from './demo-story';

// Local-time instants mean the same wall-clock moment in whatever `TZ` the run is pinned to (docs/dev/08 §8.4.2).
describe('dayBefore', () => {
	it('counts household days: 23:30 local stays on its own day, never the next UTC one', () => {
		const lateEvening = new Date(2026, 10, 30, 23, 30).getTime();
		expect(dayBefore(lateEvening, 0)).toBe('2026-11-30');
		expect(dayBefore(lateEvening, 1)).toBe('2026-11-29');
	});

	it('counts forward with a negative number of days', () => {
		const noon = new Date(2026, 10, 30, 12, 0).getTime();
		expect(dayBefore(noon, -1)).toBe('2026-12-01');
	});
});
