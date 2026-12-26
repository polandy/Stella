import { describe, expect, it } from 'bun:test';
import { COMMAND_SCHEMA_VERSION } from '#lib/commands/commands.js';
import type { CommandDeps, CommandHandlers } from '#lib/server/domain/commands/dispatch.js';
import { MEMBER, routeEvent } from '#lib/server/testing/index.js';
import type { RequestEvent } from './$types';
import { POST } from './+server';

// A batch is applied only for the member who kept it (docs/dev/02 §2.18.1): the session may have changed under an open tab.

const note = {
	id: '01K6A5ZQ3V9W8X7Y6Z5A4B3C21',
	type: 'note.add',
	payload: { contactId: 'julia', body: 'A secret', visibility: 'private', isPinned: false },
	issuedAt: 500
};

/** Posts `body` signed in as `MEMBER`, recording every receipt claim and handled command. */
async function post(body: unknown) {
	const calls: string[] = [];
	const handlers: Partial<CommandHandlers> = {
		'note.add': async (actor) => {
			calls.push(`note.add by ${actor.userId}`);
			return { noteId: 'n1' };
		}
	};
	const commandDeps: CommandDeps = {
		clock: { now: () => 1_000 },
		receipts: {
			find: async () => null,
			claim: async () => {
				calls.push('claim');
				return null;
			},
			complete: async () => {},
			reclaim: async () => false,
			release: async () => {},
			pruneBefore: async () => 0
		},
		handlers: handlers as CommandHandlers
	};
	const response = await POST(
		routeEvent<RequestEvent>({
			services: { offline: { commandDeps } },
			url: '/api/commands',
			body: JSON.stringify(body),
			headers: { 'content-type': 'application/json' }
		})
	);
	return { status: response.status, body: await response.json(), calls };
}

const batch = { schemaVersion: COMMAND_SCHEMA_VERSION, commands: [note] };

describe('POST /api/commands', () => {
	it('answers 409 to a batch another member kept, and neither claims nor applies it', async () => {
		expect(await post({ ...batch, memberId: 'someone-else' })).toEqual({
			status: 409,
			body: { error: { code: 'otherMember' } },
			calls: []
		});
	});

	it('applies a batch the signed-in member kept', async () => {
		const answer = await post({ ...batch, memberId: MEMBER.id });
		expect(answer.status).toBe(200);
		expect(answer.body.answers).toEqual([
			{ id: note.id, status: 'applied', result: { noteId: 'n1' } }
		]);
		expect(answer.calls).toEqual(['claim', `note.add by ${MEMBER.id}`]);
	});
});
