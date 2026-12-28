import { describe, expect, it } from 'bun:test';
import { createServices } from '#lib/server/services/app-services.js';
import { demoServicesWiring } from '#lib/server/testing/demo-services.js';
import { answerOf, MEMBER, routeEvent } from '#lib/server/testing/index.js';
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

	it('answers a new person with the birthday a gift form counts from', async () => {
		const wiring = demoServicesWiring();
		const member = wiring.sqlite
			.query<{ id: string; householdId: string }, []>(
				'SELECT id, household_id AS householdId FROM user LIMIT 1'
			)
			.get()!;
		const event = routeEvent<RequestEvent>({
			services: createServices(wiring),
			user: { ...MEMBER, ...member }
		});
		const request = new Request('http://stella.test/contacts/quick-add', {
			method: 'POST',
			body: JSON.stringify({ firstName: 'Mia', lastName: 'Muster', birthDate: '2019-03-14' })
		});
		const response = (await POST({ ...event, request } as RequestEvent)) as Response;
		expect(response.status).toBe(201);
		expect(await response.json()).toMatchObject({
			displayName: 'Mia Muster',
			birthDate: '2019-03-14',
			recordedBirth: '2019-03-14'
		});
	});
});
