import { describe, expect, it } from 'bun:test';
import { withDagger } from './dagger';

describe('withDagger', () => {
	it('joins the dagger to the name by a non-breaking space', () => {
		expect(withDagger('Karl Brunner')).toBe('Karl Brunner\u00a0†');
	});
});
