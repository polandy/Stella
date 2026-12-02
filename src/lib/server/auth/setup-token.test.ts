import { describe, expect, it } from 'bun:test';
import { setupTokenAccepted } from './setup-token';

describe('setupTokenAccepted', () => {
	it('needs nothing when no token is configured', () => {
		expect(setupTokenAccepted('', '')).toBe(true);
		expect(setupTokenAccepted('', 'anything')).toBe(true);
	});

	it('accepts exactly the configured token', () => {
		expect(setupTokenAccepted('s3cret', 's3cret')).toBe(true);
	});

	it('refuses a missing, wrong, prefix or longer token', () => {
		expect(setupTokenAccepted('s3cret', '')).toBe(false);
		expect(setupTokenAccepted('s3cret', 'wrong')).toBe(false);
		expect(setupTokenAccepted('s3cret', 's3cre')).toBe(false);
		expect(setupTokenAccepted('s3cret', 's3cret!')).toBe(false);
	});
});
