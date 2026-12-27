import { describe, expect, it } from 'bun:test';
import { announceSessionEnded, answersSignedOut, onSessionEnded } from './session-ended';

describe('answersSignedOut', () => {
	it('reads the guard’s redirect to the sign-in page', () => {
		expect(answersSignedOut({ type: 'redirect', location: '/login' })).toBe(true);
	});

	it('reads it as a full address with a query too, as the raw-fetch editors do', () => {
		const location = 'https://stella.test/login?signedOut=1';
		expect(answersSignedOut({ type: 'redirect', location })).toBe(true);
	});

	it.each([
		{ type: 'redirect', location: '/contacts/c-1' },
		{ type: 'success', location: '/login' },
		{ type: 'failure' },
		{ type: 'error' }
	])('takes $type $location for an ordinary answer', (result) => {
		expect(answersSignedOut(result)).toBe(false);
	});
});

describe('onSessionEnded', () => {
	it('tells the listener until it is taken off again', () => {
		let told = 0;
		const stop = onSessionEnded(() => told++);
		announceSessionEnded();
		stop();
		announceSessionEnded();
		expect(told).toBe(1);
	});
});
