import { describe, expect, it } from 'bun:test';
import { postUniform, type UniformCallDeps } from './uniform-call';

type Request = Parameters<UniformCallDeps['fetch']>[1];

/** A server whose action result is `result`; the real reader is SvelteKit's `deserialize`. */
function answering(result: unknown) {
	const calls: { url: string; init: Request }[] = [];
	const deps: UniformCallDeps = {
		fetch: async (url, init) => {
			calls.push({ url, init });
			return new Response(JSON.stringify(result));
		},
		read: (text) => JSON.parse(text)
	};
	return { calls, deps };
}

const signal = () => new AbortController().signal;
const failure = (status: number) => answering({ type: 'failure', status }).deps;

describe('postUniform', () => {
	it('posts the text to the action and hands the rewritten text back', async () => {
		const { calls, deps } = answering({ type: 'success', status: 200, data: { uniform: 'New.' } });
		const abort = signal();
		expect(await postUniform(deps, 'Old one.\nOld two.', abort)).toEqual({
			status: 'ok',
			text: 'New.'
		});
		expect(calls).toHaveLength(1);
		expect(calls[0]!.url).toBe('/gifts/stock?/uniform');
		expect(calls[0]!.init.method).toBe('POST');
		expect(calls[0]!.init.headers).toEqual({ 'x-sveltekit-action': 'true' });
		expect(calls[0]!.init.signal).toBe(abort);
		expect(calls[0]!.init.body.get('text')).toBe('Old one.\nOld two.');
	});

	it('reads 502 as unusable, 504 as slow and 503 as unreachable', async () => {
		expect(await postUniform(failure(502), 'x', signal())).toEqual({ status: 'unusable' });
		expect(await postUniform(failure(504), 'x', signal())).toEqual({ status: 'slow' });
		expect(await postUniform(failure(503), 'x', signal())).toEqual({ status: 'unreachable' });
	});

	it('reads a refusal, a crash and a success without a text as unreachable', async () => {
		for (const result of [
			{ type: 'failure', status: 400 },
			{ type: 'error', error: { message: 'boom' } },
			{ type: 'redirect', status: 303, location: '/login' },
			{ type: 'success', status: 200, data: {} }
		])
			expect(await postUniform(answering(result).deps, 'x', signal())).toEqual({
				status: 'unreachable'
			});
	});

	it('reads a network failure and a page that is no action result as unreachable', async () => {
		const down: UniformCallDeps = {
			fetch: async () => {
				throw new TypeError('Failed to fetch');
			},
			read: (text) => JSON.parse(text)
		};
		expect(await postUniform(down, 'x', signal())).toEqual({ status: 'unreachable' });
		const gateway: UniformCallDeps = {
			fetch: async () => new Response('<h1>Bad gateway</h1>', { status: 502 }),
			read: (text) => JSON.parse(text)
		};
		expect(await postUniform(gateway, 'x', signal())).toEqual({ status: 'unreachable' });
	});

	it('answers nothing for a 499', async () => {
		expect(await postUniform(failure(499), 'x', signal())).toBeNull();
	});

	it('answers nothing once it was aborted, whether the request failed or came back', async () => {
		const controller = new AbortController();
		const failing: UniformCallDeps = {
			fetch: async () => {
				controller.abort();
				throw new DOMException('aborted', 'AbortError');
			},
			read: (text) => JSON.parse(text)
		};
		expect(await postUniform(failing, 'x', controller.signal)).toBeNull();
		const late = answering({ type: 'success', status: 200, data: { uniform: 'Late.' } });
		expect(await postUniform(late.deps, 'x', controller.signal)).toBeNull();
	});
});
