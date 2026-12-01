import { describe, expect, it } from 'bun:test';
import { AssistantUnreachableError } from '../domain/assistant/ports';
import { createOpenAiCompatibleModel } from './openai-compatible';

interface Seen {
	url: string;
	init: RequestInit;
}

/** A fetch that answers with `respond`, recording what it was asked. */
function fakeFetch(respond: (init: RequestInit) => Response | Promise<Response>) {
	const seen: Seen[] = [];
	const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
		seen.push({ url: String(input), init });
		return respond(init);
	}) as typeof globalThis.fetch;
	return { fetch, seen };
}

const answering = (content: unknown) =>
	new Response(JSON.stringify({ choices: [{ message: { role: 'assistant', content } }] }), {
		headers: { 'content-type': 'application/json' }
	});

const request = { system: 'S', user: 'U', schema: { type: 'object' } };
const model = (
	fetch: typeof globalThis.fetch,
	extra: { apiKey?: string | null; timeout?: () => AbortSignal } = {}
) =>
	createOpenAiCompatibleModel({
		url: 'http://coolermaster:11434/v1',
		model: 'qwen3:14b',
		apiKey: extra.apiKey ?? null,
		fetch,
		timeout: extra.timeout
	});

describe('createOpenAiCompatibleModel', () => {
	it('asks the chat completions endpoint for structured output without thinking, and parses the answer', async () => {
		const { fetch, seen } = fakeFetch(() => answering('{"items":[]}'));
		expect(await model(fetch).complete(request)).toEqual({ items: [] });
		expect(seen[0].url).toBe('http://coolermaster:11434/v1/chat/completions');
		expect(seen[0].init.method).toBe('POST');
		expect(JSON.parse(String(seen[0].init.body))).toEqual({
			model: 'qwen3:14b',
			messages: [
				{ role: 'system', content: 'S' },
				{ role: 'user', content: 'U' }
			],
			response_format: {
				type: 'json_schema',
				json_schema: { name: 'answer', schema: { type: 'object' }, strict: true }
			},
			temperature: 0,
			reasoning_effort: 'none',
			stream: false
		});
		expect(new Headers(seen[0].init.headers).get('authorization')).toBeNull();
	});

	it('sends the key when the runtime wants one', async () => {
		const { fetch, seen } = fakeFetch(() => answering('{}'));
		await model(fetch, { apiKey: 'sk-1' }).complete(request);
		expect(new Headers(seen[0].init.headers).get('authorization')).toBe('Bearer sk-1');
	});

	it('hands back content that is no JSON as it is, for the domain to refuse', async () => {
		const { fetch } = fakeFetch(() => answering('Sure! Here you go.'));
		expect(await model(fetch).complete(request)).toBe('Sure! Here you go.');
	});

	it('hands back an answer without content as undefined', async () => {
		const { fetch } = fakeFetch(() => new Response('{"choices":[]}'));
		expect(await model(fetch).complete(request)).toBeUndefined();
	});

	it('says the model is unreachable when the runtime refuses, without the answer’s body', async () => {
		const { fetch } = fakeFetch(
			() => new Response('model "qwen3:14b" not found, secret detail', { status: 404 })
		);
		const asked = model(fetch).complete(request);
		await expect(asked).rejects.toBeInstanceOf(AssistantUnreachableError);
		await expect(asked).rejects.toMatchObject({ reason: 'HTTP 404' });
	});

	it('says the model is unreachable when the connection fails', async () => {
		const { fetch } = fakeFetch(() => Promise.reject(new TypeError('Unable to connect')));
		await expect(model(fetch).complete(request)).rejects.toMatchObject({
			name: 'AssistantUnreachableError',
			reason: 'Unable to connect'
		});
	});

	it('gives up when its time is up', async () => {
		const { fetch, seen } = fakeFetch((init) =>
			init.signal?.aborted ? Promise.reject(init.signal.reason) : answering('{}')
		);
		await expect(
			model(fetch, {
				timeout: () => AbortSignal.abort(new DOMException('late', 'TimeoutError'))
			}).complete(request)
		).rejects.toMatchObject({
			name: 'AssistantUnreachableError',
			reason: 'timed out'
		});
		expect(seen).toHaveLength(1);
	});
});
