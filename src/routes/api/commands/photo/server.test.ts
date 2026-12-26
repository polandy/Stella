import { describe, expect, it } from 'bun:test';
import type { CommandDeps, CommandHandlers } from '#lib/server/domain/commands/dispatch.js';
import { formOf, MEMBER, routeEvent } from '#lib/server/testing/index.js';
import type { RequestEvent } from './$types';
import { POST } from './+server';

// A kept photo is taken only from the member who kept it (docs/dev/02 §2.18.1).

const PHOTO_ID = '01K6A5ZQ3V9W8X7Y6Z5A4B3C22';

/** Posts a photo naming `memberId`, signed in as `MEMBER`, recording claims and handled photos. */
async function post(memberId: string | File | null) {
	const calls: string[] = [];
	const handlers: Partial<CommandHandlers> = {
		'moment.photo': async (actor) => {
			calls.push(`moment.photo by ${actor.userId}`);
			return 'ph1';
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
			services: { immich: null, offline: { commandDeps } },
			url: '/api/commands/photo',
			form: formOf({
				...(memberId === null ? {} : { memberId }),
				id: PHOTO_ID,
				type: 'moment.photo',
				parentId: '01K6A5ZQ3V9W8X7Y6Z5A4B3C21',
				image: new File(['i'], 'photo.jpg'),
				thumb: new File(['t'], 'thumb.jpg'),
				width: '4',
				height: '3'
			})
		})
	);
	return { status: response.status, body: await response.json(), calls };
}

describe('POST /api/commands/photo', () => {
	it('answers 409 to a photo another member kept, and neither claims nor stores it', async () => {
		expect(await post('someone-else')).toEqual({
			status: 409,
			body: { error: { code: 'otherMember' } },
			calls: []
		});
	});

	it('answers 400 to a member that is no id', async () => {
		expect(await post(new File(['x'], 'x.txt'))).toEqual({
			status: 400,
			body: { error: { code: 'invalidForm' } },
			calls: []
		});
	});

	for (const [who, memberId] of [
		['the signed-in member kept', MEMBER.id],
		['from a page loaded before photos named their member', null]
	] as const) {
		it(`stores a photo ${who}`, async () => {
			expect(await post(memberId)).toEqual({
				status: 200,
				body: { answer: { id: PHOTO_ID, status: 'applied', result: 'ph1' } },
				calls: ['claim', `moment.photo by ${MEMBER.id}`]
			});
		});
	}
});
