import { describe, expect, it } from 'bun:test';
import { utcZoneWarning } from './zone';

describe('utcZoneWarning', () => {
	it.each(['UTC', 'Etc/UTC'])('warns for %s and names TZ', (zone) => {
		expect(utcZoneWarning(zone)).toContain('Set TZ in .env');
	});
	it('stays quiet for a household zone', () => {
		expect(utcZoneWarning('Europe/Zurich')).toBeNull();
	});
});
