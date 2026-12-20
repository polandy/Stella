import { beforeEach, describe, expect, it } from 'bun:test';
import type { ApiTokenDeps, ApiTokenRecord } from '#lib/server/auth/api-tokens.js';
import { answerOf, formOf, routeEvent, type FakeServices } from '#lib/server/testing/index.js';
import { actions, load } from './+page.server';

// What a new token may do is the member's choice, shown on the list (docs/dev/02 §2.16.1); the repository is an in-memory fake.

const NOW = 1_760_000_000_000;

let rows: ApiTokenRecord[];
let services: FakeServices;

beforeEach(() => {
	rows = [];
	let seq = 0;
	const apiTokenDeps: ApiTokenDeps = {
		tokens: {
			insert: async (record) => void rows.push(record),
			findByHash: async () => null,
			listForUser: async (userId, scope) =>
				rows.filter((r) => r.userId === userId && r.scope === scope),
			deleteForUser: async () => false,
			deleteScopeForUser: async () => false,
			replaceForUser: async () => {},
			touch: async () => {}
		},
		clock: { now: () => NOW },
		ids: { next: () => `tok-${++seq}` },
		generateSecret: () => 'secret'
	};
	services = { auth: { apiTokenDeps } };
});

const creating = (fields: Record<string, string>) =>
	answerOf(
		actions.create!(routeEvent({ services, url: '/settings/api-tokens', form: formOf(fields) }))
	);

describe('creating a token', () => {
	it('mints a read-only token when the member asks for one, and lists it as such', async () => {
		const answer = await creating({ name: 'Chat client', lifetimeDays: '30', access: 'read' });
		expect(answer).toEqual({
			kind: 'data',
			data: { created: { token: 'stella_secret', name: 'Chat client', access: 'read' } }
		});
		expect(rows.map((r) => [r.name, r.access])).toEqual([['Chat client', 'read']]);
		const page = (await load(routeEvent({ services, url: '/settings/api-tokens' }))) as {
			tokens: { name: string; access: string }[];
			accessLevels: string[];
			defaultAccess: string;
		};
		expect(page.tokens.map((t) => [t.name, t.access])).toEqual([['Chat client', 'read']]);
		expect(page.accessLevels).toEqual(['read', 'full']);
		expect(page.defaultAccess).toBe('read');
	});

	it('mints a token that may also write', async () => {
		await creating({ name: 'Import script', lifetimeDays: '90', access: 'full' });
		expect(rows.map((r) => r.access)).toEqual(['full']);
	});

	it('refuses a form that does not say what the token may do, and mints nothing', async () => {
		for (const access of [undefined, 'admin']) {
			const fields: Record<string, string> = { name: 'Chat client', lifetimeDays: '30' };
			if (access) fields.access = access;
			expect(await creating(fields)).toEqual({
				kind: 'fail',
				status: 400,
				data: { error: 'Please check the form and try again.' }
			});
		}
		expect(rows).toEqual([]);
	});
});
