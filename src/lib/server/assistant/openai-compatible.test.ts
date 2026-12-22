import { describe, expect, it } from 'bun:test';
import { AssistantTimedOutError, AssistantUnreachableError } from '../domain/assistant/ports';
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

const open = new AbortController().signal;
const request = { system: 'S', user: 'U', schema: { type: 'object' }, signal: open };
const model = (
	fetch: typeof globalThis.fetch,
	extra: Partial<Parameters<typeof createOpenAiCompatibleModel>[0]> = {}
) =>
	createOpenAiCompatibleModel({
		url: 'http://coolermaster:11434/v1',
		model: 'gemma4:26b-a4b',
		apiKey: null,
		temperature: 0,
		reasoningEffort: 'none',
		fetch,
		log: () => {},
		...extra
	});

describe('createOpenAiCompatibleModel', () => {
	it('asks the chat completions endpoint for structured output without thinking, and parses the answer', async () => {
		const { fetch, seen } = fakeFetch(() => answering('{"items":[]}'));
		expect(await model(fetch).complete(request)).toEqual({ items: [] });
		expect(seen[0].url).toBe('http://coolermaster:11434/v1/chat/completions');
		expect(seen[0].init.method).toBe('POST');
		expect(JSON.parse(String(seen[0].init.body))).toEqual({
			model: 'gemma4:26b-a4b',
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

	it('sends the configured temperature and effort, and leaves out each set to the provider default', async () => {
		const { fetch, seen } = fakeFetch(() => answering('{}'));
		await model(fetch, { temperature: 0.4, reasoningEffort: 'low' }).complete(request);
		await model(fetch, { temperature: null, reasoningEffort: null }).complete(request);
		const [tuned, plain] = seen.map((s) => JSON.parse(String(s.init.body)));
		expect(tuned).toMatchObject({ temperature: 0.4, reasoning_effort: 'low' });
		expect(Object.keys(plain)).toEqual(['model', 'messages', 'response_format', 'stream']);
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
			() => new Response('model "gemma4:26b-a4b" not found, secret detail', { status: 404 })
		);
		const logged: string[] = [];
		const asked = model(fetch, { log: (m) => logged.push(m) }).complete(request);
		await expect(asked).rejects.toBeInstanceOf(AssistantUnreachableError);
		await expect(asked).rejects.toMatchObject({ reason: 'HTTP 404' });
		expect(logged).toEqual([
			'Assistant: gemma4:26b-a4b at http://coolermaster:11434/v1 answered HTTP 404.'
		]);
	});

	it('says the model is unreachable when the connection fails', async () => {
		const { fetch } = fakeFetch(() => Promise.reject(new TypeError('Unable to connect')));
		await expect(model(fetch).complete(request)).rejects.toMatchObject({
			name: 'AssistantUnreachableError',
			reason: 'Unable to connect'
		});
	});

	/** A model that answers only once the request is given up on. */
	const silent = () =>
		fakeFetch(
			(init) =>
				new Promise<Response>((_, reject) =>
					init.signal?.addEventListener('abort', () => reject(init.signal?.reason))
				)
		);

	it('says it took too long when the deadline fires', async () => {
		const { fetch, seen } = silent();
		const deadline = new AbortController();
		const answer = model(fetch).complete({ ...request, signal: deadline.signal });
		deadline.abort(new DOMException('late', 'TimeoutError'));
		await expect(answer).rejects.toBeInstanceOf(AssistantTimedOutError);
		await expect(answer).rejects.toMatchObject({ reason: 'timed out' });
		expect(seen[0]?.init.signal?.aborted).toBe(true);
	});

	it('ends an aborted request with the abort itself, not as an unreachable model', async () => {
		const { fetch, seen } = silent();
		const browser = new AbortController();
		const answer = model(fetch).converse({ messages: [], tools: [], signal: browser.signal });
		browser.abort();
		await expect(answer).rejects.toBe(browser.signal.reason);
		expect(seen[0]?.init.signal?.aborted).toBe(true);
	});

	it('does not take an abort while the answer is read for an answer without content', async () => {
		const browser = new AbortController();
		const { fetch } = fakeFetch(() => {
			const response = new Response('{}');
			response.json = async () => {
				browser.abort();
				throw browser.signal.reason;
			};
			return response;
		});
		const answer = model(fetch).complete({ ...request, signal: browser.signal });
		// The reason exists only once the call has aborted, so it is read afterwards.
		const failure = await answer.catch((error: unknown) => error);
		expect(failure).toBe(browser.signal.reason);
	});

	it('says it took too long when the runtime itself gives the request up', async () => {
		const { fetch } = fakeFetch(() => Promise.reject(new DOMException('idle', 'TimeoutError')));
		await expect(model(fetch).complete(request)).rejects.toBeInstanceOf(AssistantTimedOutError);
	});
});

describe('converse', () => {
	const tool = { name: 'propose_note', description: 'A note.', parameters: { type: 'object' } };
	const calling = (message: unknown) =>
		new Response(JSON.stringify({ choices: [{ message }] }), {
			headers: { 'content-type': 'application/json' }
		});

	it('offers the tools as functions and hands the conversation over in the chat API’s shape', async () => {
		const { fetch, seen } = fakeFetch(() => calling({ role: 'assistant', content: 'ok' }));
		await model(fetch).converse({
			messages: [
				{ role: 'system', content: 'S' },
				{ role: 'user', content: 'U' },
				{
					role: 'assistant',
					content: null,
					toolCalls: [{ id: 'c1', name: 'person', arguments: { name: 'Lio' } }]
				},
				{ role: 'tool', toolCallId: 'c1', content: '{"records":[]}' }
			],
			tools: [tool],
			signal: open
		});
		expect(JSON.parse(String(seen[0]?.init.body))).toEqual({
			model: 'gemma4:26b-a4b',
			messages: [
				{ role: 'system', content: 'S' },
				{ role: 'user', content: 'U' },
				{
					role: 'assistant',
					content: null,
					tool_calls: [
						{
							id: 'c1',
							type: 'function',
							function: { name: 'person', arguments: '{"name":"Lio"}' }
						}
					]
				},
				{ role: 'tool', tool_call_id: 'c1', content: '{"records":[]}' }
			],
			tools: [{ type: 'function', function: tool }],
			tool_choice: 'auto',
			temperature: 0,
			reasoning_effort: 'none',
			stream: false
		});
	});

	it('reads each call, its arguments from a JSON string or an object, names one without an id, and keeps one without a name as nameless', async () => {
		const { fetch } = fakeFetch(() =>
			calling({
				role: 'assistant',
				content: null,
				tool_calls: [
					{
						id: 'a',
						type: 'function',
						function: { name: 'propose_note', arguments: '{"text":"x"}' }
					},
					{ type: 'function', function: { name: 'propose_school', arguments: { text: 'y' } } },
					{ id: 'c', type: 'function', function: { name: 'propose_note', arguments: 'not json' } },
					{ id: 'd', type: 'function', function: {} }
				]
			})
		);
		expect(await model(fetch).converse({ messages: [], tools: [tool], signal: open })).toEqual({
			content: null,
			toolCalls: [
				{ id: 'a', name: 'propose_note', arguments: { text: 'x' } },
				{ id: 'call_1', name: 'propose_school', arguments: { text: 'y' } },
				{ id: 'c', name: 'propose_note', arguments: 'not json' },
				{ id: 'd', name: '', arguments: null }
			]
		});
	});

	it('is null when the answer holds no message, and refuses an error status as unreachable', async () => {
		const empty = fakeFetch(() => new Response('{"choices":[]}'));
		expect(await model(empty.fetch).converse({ messages: [], tools: [], signal: open })).toBeNull();
		const failing = fakeFetch(() => new Response('nope', { status: 500 }));
		await expect(
			model(failing.fetch).converse({ messages: [], tools: [], signal: open })
		).rejects.toThrow(AssistantUnreachableError);
	});
});
