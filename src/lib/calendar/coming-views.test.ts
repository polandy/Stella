import { describe, expect, it } from 'bun:test';
import { COMING_VIEWS, comingViewPath } from './coming-views';

describe('the Coming up views', () => {
	it('the four views are all, gifts, todos and outings in this order', () => {
		expect(COMING_VIEWS).toEqual(['all', 'gifts', 'todos', 'outings']);
	});

	it('each view has its page', () => {
		expect(COMING_VIEWS.map(comingViewPath)).toEqual(['/coming', '/gifts', '/todos', '/plans']);
	});
});
