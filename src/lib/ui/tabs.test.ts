import { describe, expect, it } from 'bun:test';
import { tabAfterKey } from './tabs';

// One Tab stop; arrows move along the list, wrapping at either end (WAI-ARIA tabs).

const TABS = ['all', 'stella', 'immich'] as const;

describe('tabAfterKey', () => {
	it('steps right and left along the list', () => {
		expect(tabAfterKey(TABS, 'all', 'ArrowRight')).toBe('stella');
		expect(tabAfterKey(TABS, 'stella', 'ArrowLeft')).toBe('all');
	});

	it('wraps round at either end', () => {
		expect(tabAfterKey(TABS, 'immich', 'ArrowRight')).toBe('all');
		expect(tabAfterKey(TABS, 'all', 'ArrowLeft')).toBe('immich');
	});

	it('leaves every other key to the page', () => {
		expect(tabAfterKey(TABS, 'all', 'Enter')).toBeNull();
		expect(tabAfterKey(TABS, 'all', 'ArrowDown')).toBeNull();
	});

	it('has nowhere to go in an empty list', () => {
		expect(tabAfterKey([], 'all', 'ArrowRight')).toBeNull();
	});
});
