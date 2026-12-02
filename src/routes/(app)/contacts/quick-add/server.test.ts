import { describe, expect, it } from 'bun:test';
import { answerOf, routeEvent } from '#lib/server/testing/index.js';
import { POST } from './+server';
import type { RequestEvent } from './$types';

// Quick-add answers 400 for a body that is no JSON, never a 500 (docs/dev/02 §2.2.2).

const post = (body: string) => {
	const event = routeEvent<RequestEvent>({ services: {} });
	const request = new Request('http://stella.test/contacts/quick-add', { method: 'POST', body });
	return answerOf(POST({ ...event, request } as RequestEvent));
};

describe('POST /contacts/quick-add', () => {
	it('answers 400 for malformed JSON', async () => {
		const answer = await post('{"firstName":');
		expect(answer.kind).toBe('error');
		expect(answer).toMatchObject({ status: 400 });
	});

	it('answers 400 for JSON that fails the schema', async () => {
		expect(await post('{"visibility":"everyone"}')).toMatchObject({ kind: 'error', status: 400 });
	});
});
