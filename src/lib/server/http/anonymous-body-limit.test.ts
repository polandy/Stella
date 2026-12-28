import { describe, expect, it } from 'bun:test';
import {
	ANONYMOUS_BODY_LIMIT_BYTES,
	anonymousBodyRefusal,
	judgeAnonymousBody
} from './anonymous-body-limit';

const post = (contentLength: string | null, chunked = false) =>
	judgeAnonymousBody({ method: 'POST', contentLength, chunked });

describe('judgeAnonymousBody', () => {
	it('lets a small form through, up to exactly the limit', () => {
		expect(post('300')).toBe('ok');
		expect(post(String(ANONYMOUS_BODY_LIMIT_BYTES))).toBe('ok');
	});

	it('refuses one byte past the limit', () => {
		expect(post(String(ANONYMOUS_BODY_LIMIT_BYTES + 1))).toBe('too-large');
	});

	it('refuses a chunked body and a nonsense length, both unjudgeable', () => {
		expect(post(null, true)).toBe('length-required');
		expect(post('abc')).toBe('length-required');
		expect(post('-5')).toBe('length-required');
	});

	it('ignores requests that carry no body', () => {
		expect(post(null)).toBe('ok');
		expect(judgeAnonymousBody({ method: 'GET', contentLength: '999999', chunked: false })).toBe(
			'ok'
		);
	});
});

describe('anonymousBodyRefusal', () => {
	const request = (headers: Record<string, string>) =>
		new Request('http://localhost/login', { method: 'POST', headers, body: 'x' });

	it('answers 413 for an oversized anonymous body and 411 for a chunked one', () => {
		const big = String(ANONYMOUS_BODY_LIMIT_BYTES + 1);
		expect(anonymousBodyRefusal(false, request({ 'content-length': big }))?.status).toBe(413);
		expect(anonymousBodyRefusal(false, request({ 'transfer-encoding': 'chunked' }))?.status).toBe(
			411
		);
	});

	it('lets a small anonymous form through', () => {
		expect(anonymousBodyRefusal(false, request({ 'content-length': '200' }))).toBeNull();
	});

	it('never holds a signed-in request (cookie or bearer token) to the small cap', () => {
		const big = String(ANONYMOUS_BODY_LIMIT_BYTES * 100);
		expect(anonymousBodyRefusal(true, request({ 'content-length': big }))).toBeNull();
		expect(anonymousBodyRefusal(true, request({ 'transfer-encoding': 'chunked' }))).toBeNull();
	});

	it('answers an oversized form action as the sign-in redirect, so the form keeps its text', async () => {
		const big = String(ANONYMOUS_BODY_LIMIT_BYTES + 1);
		const refusal = anonymousBodyRefusal(
			false,
			request({ 'content-length': big, 'x-sveltekit-action': 'true' })
		);
		expect(refusal?.status).toBe(200);
		expect(await refusal?.json()).toEqual({ type: 'redirect', status: 302, location: '/login' });
	});

	it('still refuses a chunked anonymous form action for want of a length', () => {
		const refusal = anonymousBodyRefusal(
			false,
			request({ 'transfer-encoding': 'chunked', 'x-sveltekit-action': 'true' })
		);
		expect(refusal?.status).toBe(411);
	});
});
