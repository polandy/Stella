import { describe, expect, it } from 'bun:test';
import { askPath, askedIn } from './ask-link';

describe('askPath and askedIn', () => {
	it('carry a question to Home’s composer and read it back', () => {
		const path = askPath('Was wünscht sich Lea? & mehr');
		expect(path).toBe('/?compose&ask=Was%20w%C3%BCnscht%20sich%20Lea%3F%20%26%20mehr');
		expect(askedIn(new URL(path, 'http://x').searchParams)).toBe('Was wünscht sich Lea? & mehr');
	});

	it('read no question from a Home without one, or with an empty one', () => {
		expect(askedIn(new URLSearchParams('compose'))).toBeNull();
		expect(askedIn(new URLSearchParams('compose&ask=%20'))).toBeNull();
	});
});
