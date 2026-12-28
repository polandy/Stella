import { describe, expect, it } from 'bun:test';
import { RULES } from './add-rules';

describe('the date.add rule', () => {
	it('names the date row it wrote', () => {
		expect(RULES['date.add'].idOf({ dateId: 'd1' })).toBe('d1');
	});

	// A birthday is sent as contact.setBirthday before it reaches the rule (ADR-152); one that slips through fails loud.
	it('refuses an answer without a date row, as only a birthday has none', () => {
		expect(() => RULES['date.add'].idOf({ dateId: null })).toThrow(
			'A birthday sent as date.add reached a date rule'
		);
	});
});
