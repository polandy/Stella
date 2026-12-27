import { describe, expect, it } from 'bun:test';
import { savedMomentAnchor } from './saved-moment';

describe('a moment just saved', () => {
	it('is found by the id of its journal entry', () => {
		expect(savedMomentAnchor('01HXYZ')).toBe('moment-01HXYZ');
	});
});
