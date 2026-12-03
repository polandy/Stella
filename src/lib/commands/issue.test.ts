import { afterEach, describe, expect, it } from 'bun:test';
import { deviceClock } from '#lib/dates/device-clock.svelte.js';
import { issueCommand, issueCommandOrNull } from './issue.svelte.js';

const realNow = deviceClock.now;
afterEach(() => {
	deviceClock.now = realNow;
});

const draft = {
	id: 'c1',
	type: 'todo.tick',
	payload: { contactId: 'p1', todoId: 't1' }
} as const;

describe('issueCommand', () => {
	it('stamps the device clock and keeps the rest as it was', () => {
		deviceClock.now = () => 42;
		expect(issueCommand(draft)).toEqual({ ...draft, issuedAt: 42 });
	});

	it('answers null for a form that is no command yet, without reading the clock', () => {
		deviceClock.now = () => {
			throw new Error('clock read');
		};
		expect(issueCommandOrNull(null)).toBeNull();
	});
});
