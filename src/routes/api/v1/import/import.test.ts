import { describe, expect, it } from 'bun:test';
import { routeEvent } from '#lib/server/testing/route-event.js';
import { POST } from './+server';

// The import writes, so a token that may only read is turned away before the body is read.

type PostEvent = Parameters<typeof POST>[0];

const post = (apiAccess: 'read' | 'full') =>
	POST(routeEvent<PostEvent>({ services: {}, apiAccess, url: '/api/v1/import', body: 'not json' }));

describe('POST /api/v1/import', () => {
	it('turns away a token that may only read', async () => {
		const response = await post('read');
		expect(response.status).toBe(403);
		expect(await response.json()).toEqual({ error: { code: 'readOnlyToken' } });
	});

	it('reads the body of a token that may write', async () => {
		const response = await post('full');
		expect(response.status).toBe(400);
		expect(await response.json()).toEqual({ error: { code: 'invalidJson' } });
	});
});
