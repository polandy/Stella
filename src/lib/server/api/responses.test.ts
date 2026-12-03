import { describe, expect, it } from 'bun:test';
import { badRequest, unauthorized } from './responses';

// What the API answers when it cannot reach the request (docs/dev/02 §2.16.1): a status, a `code` and no sentence.

describe('unauthorized', () => {
	it('is a 401 that asks for a Bearer token, with a code and nothing else', async () => {
		const res = unauthorized();
		expect(res.status).toBe(401);
		expect(res.headers.get('WWW-Authenticate')).toBe('Bearer');
		expect(res.headers.get('content-type')).toContain('application/json');
		expect(await res.json()).toEqual({ error: { code: 'unauthorized' } });
	});
});

describe('badRequest', () => {
	it.each(['invalidJson', 'invalidDryRun'] as const)(
		'is a 400 carrying the code %s',
		async (code) => {
			const res = badRequest(code);
			expect(res.status).toBe(400);
			expect(res.headers.get('WWW-Authenticate')).toBeNull();
			expect(await res.json()).toEqual({ error: { code } });
		}
	);
});
