import { describe, expect, it } from 'bun:test';
import { ANONYMOUS_BODY_LIMIT_BYTES, judgeAnonymousBody } from './anonymous-body-limit';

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
