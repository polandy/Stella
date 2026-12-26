import { describe, expect, it } from 'bun:test';
import { SESSION_REFUSED_HEADER, sessionRefused } from '#lib/pwa/member-binding.js';
import { markSessionRefusal } from './session-refusal';

const marked = (status: number, asked = { signedIn: false, viaApi: false }) => {
	const answer = new Response(null, { status });
	markSessionRefusal(answer, asked);
	return answer;
};

describe('the mark on Stella’s own refusal', () => {
	it('is on a 401 to a browser without a session, and the device reads it as the end of one', () => {
		expect(sessionRefused(marked(401))).toBe(true);
	});

	it('is on no other answer', () => {
		for (const status of [200, 302, 403, 404, 500, 503]) {
			expect(marked(status).headers.has(SESSION_REFUSED_HEADER)).toBe(false);
		}
	});

	it('is not on a refused API token, nor on a 401 to somebody signed in', () => {
		expect(sessionRefused(marked(401, { signedIn: false, viaApi: true }))).toBe(false);
		expect(sessionRefused(marked(401, { signedIn: true, viaApi: false }))).toBe(false);
	});
});
