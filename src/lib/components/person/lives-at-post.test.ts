import { afterEach, describe, expect, it, spyOn } from 'bun:test';
import { onSessionEnded } from '../../forms/session-ended';
import { postLivesAt } from './lives-at-post';

const fetched = spyOn(globalThis, 'fetch');

afterEach(() => fetched.mockReset());

async function post(answer: object) {
	fetched.mockResolvedValue(new Response(JSON.stringify(answer)));
	let told = 0;
	const stop = onSessionEnded(() => told++);
	const moved = await postLivesAt('c-1', 'Seeweg 1', ['c-2']);
	stop();
	return { moved, told };
}

describe('postLivesAt', () => {
	it('takes the redirect back to the page for a move that went through', async () => {
		const answer = { type: 'redirect', status: 303, location: '/contacts/c-1' };
		expect(await post(answer)).toEqual({ moved: true, told: 0 });
	});

	it('takes the redirect to the sign-in page for a move that did not', async () => {
		const answer = { type: 'redirect', status: 302, location: '/login' };
		expect(await post(answer)).toEqual({ moved: false, told: 1 });
	});

	it('answers that a refused move did not go through', async () => {
		expect(await post({ type: 'failure', status: 400 })).toEqual({ moved: false, told: 0 });
	});
});
