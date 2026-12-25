import { describe, expect, it } from 'bun:test';
import { PEOPLE_VIEWS, peopleViewPath } from './views';

describe('the People views', () => {
	it('the three views are list, circles and map in this order', () => {
		expect(PEOPLE_VIEWS).toEqual(['list', 'circles', 'map']);
	});

	it('each view has its page', () => {
		expect(PEOPLE_VIEWS.map(peopleViewPath)).toEqual(['/contacts', '/circles', '/graph']);
	});
});
