import { describe, expect, it } from 'bun:test';
import type { SubmitFunction } from '$app/forms';
import { savedEnhance } from '../undo/saved';
import { onSessionEnded } from './session-ended';
import { stayOnPage } from './stay-on-page';

type Input = Parameters<SubmitFunction>[0];
type After = Exclude<Awaited<ReturnType<SubmitFunction>>, void>;
type Options = Parameters<Parameters<After>[0]['update']>[0];

const input = {} as Input;

function answer(calls: Options[]): Parameters<After>[0] {
	return {
		formData: new FormData(),
		formElement: {} as HTMLFormElement,
		action: new URL('http://stella.test/settings?/x'),
		result: { type: 'success', status: 200, location: '/settings' },
		update: async (options) => void calls.push(options)
	};
}

async function settle(submit?: SubmitFunction): Promise<Options[]> {
	const calls: Options[] = [];
	const after = await stayOnPage(submit)(input);
	if (after) await after(answer(calls));
	return calls;
}

describe('stayOnPage', () => {
	it('answers on the current page when the form brings no callback', async () => {
		expect(await settle()).toEqual([{ navigate: false }]);
	});

	it('answers on the current page when the callback asks for the default', async () => {
		expect(
			await settle(
				() =>
					({ update }) =>
						update({ reset: false })
			)
		).toEqual([{ navigate: false, reset: false }]);
	});

	it('leaves a navigation the form asks for itself', async () => {
		expect(
			await settle(
				() =>
					({ update }) =>
						update({ navigate: true })
			)
		).toEqual([{ navigate: true }]);
	});

	it('updates nothing when the callback handles the answer alone', async () => {
		expect(await settle(() => () => {})).toEqual([]);
	});
});

describe('stayOnPage once the session has ended', () => {
	const signedOut = { type: 'redirect', status: 302, location: '/login' } as const;

	async function answerSignedOut(submit?: SubmitFunction) {
		const calls: Options[] = [];
		let told = 0;
		const stop = onSessionEnded(() => told++);
		const after = await stayOnPage(submit)(input);
		if (after) await after({ ...answer(calls), result: signedOut });
		stop();
		return { calls, told };
	}

	it('leaves the page and its typed text alone, and says so once', async () => {
		expect(await answerSignedOut()).toEqual({ calls: [], told: 1 });
	});

	it('does not report the save as saved or close its form', async () => {
		const notices: string[] = [];
		let closed = 0;
		const saved = savedEnhance({ notify: (text) => notices.push(text) }, 'Saved', () => closed++);
		expect(await answerSignedOut(saved)).toEqual({ calls: [], told: 1 });
		expect({ notices, closed }).toEqual({ notices: [], closed: 0 });
	});

	it('hands the callback a failed save, whose update changes nothing', async () => {
		const seen: unknown[] = [];
		const { calls } = await answerSignedOut(() => async ({ result, update }) => {
			seen.push(result);
			await update({ navigate: true });
		});
		expect(seen).toEqual([
			{ type: 'failure', status: 401, location: 'http://stella.test/settings?/x', data: {} }
		]);
		expect(calls).toEqual([]);
	});
});
