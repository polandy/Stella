import { afterEach, beforeEach, describe, expect, it, spyOn, type Mock } from 'bun:test';
import { COMMAND_SCHEMA_VERSION, type JsonCommand } from '../commands/commands';
import { postCommands, postPhoto } from './outbox-wire';

// Each request names the member whose items it carries, so Stella can turn them away under another's session (docs/dev/02 §2.18.1).

const note: JsonCommand = {
	id: 'a',
	type: 'note.add',
	payload: { contactId: 'julia', body: 'x', visibility: 'private', isPinned: false },
	issuedAt: 1
};
const photo = {
	parentId: 'a',
	type: 'moment.photo' as const,
	photo: { id: 'p1', image: new Blob(['i']), thumb: new Blob(['t']), width: 4, height: 3 }
};

let fetched: Mock<typeof fetch>;
beforeEach(() => {
	fetched = spyOn(globalThis, 'fetch');
});
// Restored, not reset: a spy left in place answers later test files.
afterEach(() => {
	fetched.mockRestore();
});
const answerWith = (status: number, body: unknown) =>
	fetched.mockResolvedValue(Response.json(body, { status }));

describe('the outbox’s requests', () => {
	it('name the member with a batch', async () => {
		answerWith(200, { answers: [] });
		await postCommands('u1', [note]);
		expect(JSON.parse(String(fetched.mock.calls[0]?.[1]?.body))).toEqual({
			schemaVersion: COMMAND_SCHEMA_VERSION,
			memberId: 'u1',
			commands: [note]
		});
	});

	it('name the member with a photo', async () => {
		answerWith(200, { answer: { id: 'p1', status: 'applied', result: 'ph1' } });
		await postPhoto('u1', photo, 'too large');
		expect((fetched.mock.calls[0]?.[1]?.body as FormData).get('memberId')).toBe('u1');
	});

	it('take a 409 as no answer, so what was sent stays kept', async () => {
		answerWith(409, { error: { code: 'otherMember' } });
		expect(await postCommands('u1', [note])).toBeNull();
		answerWith(409, { error: { code: 'otherMember' } });
		expect(await postPhoto('u1', photo, 'too large')).toBeNull();
	});
});
