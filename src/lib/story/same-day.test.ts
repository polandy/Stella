import { describe, expect, it } from 'bun:test';
import { joinedMoment, type OwnMoment } from './same-day';

const OWN: OwnMoment[] = [
	{ id: 'e1', day: '2026-10-09', visibility: 'shared' },
	{ id: 'e2', day: '2026-10-08', visibility: 'private' }
];

describe('joinedMoment', () => {
	it('finds the moment of that day and audience, which a new one joins', () => {
		expect(joinedMoment(OWN, { day: '2026-10-09', visibility: 'shared' })?.id).toBe('e1');
		expect(joinedMoment(OWN, { day: '2026-10-08', visibility: 'private' })?.id).toBe('e2');
	});

	it.each([
		['another audience', { day: '2026-10-09', visibility: 'private' as const }],
		['another day', { day: '2026-10-07', visibility: 'shared' as const }]
	])('finds none for %s', (_, at) => {
		expect(joinedMoment(OWN, at)).toBeNull();
	});

	it('finds none in an empty journal', () => {
		expect(joinedMoment([], { day: '2026-10-09', visibility: 'shared' })).toBeNull();
	});
});
