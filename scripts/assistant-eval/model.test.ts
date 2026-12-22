import { describe, expect, it, spyOn } from 'bun:test';
import { AssistantUnreachableError } from '../../src/lib/server/domain/assistant/ports';
import { createEvalModel, withoutEndpoint } from './model';

const endpoint = { url: 'http://model.example.org:1234/v1', model: 'secret-model:1b' };
const options = {
	reasoningEffort: 'none' as const,
	fetch: (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch
};
const request = {
	system: 'S',
	user: 'U',
	schema: { type: 'object' },
	signal: new AbortController().signal
};

describe('createEvalModel', () => {
	it('tells of an HTTP 500 without the address and the model name', async () => {
		const printed: string[] = [];
		const asked = createEvalModel(endpoint, {
			...options,
			print: (message) => printed.push(message)
		}).complete(request);
		await expect(asked).rejects.toThrow(AssistantUnreachableError);
		expect(printed).toEqual(['Assistant: <hidden> at <hidden> answered HTTP 500.']);
	});

	it('hides both on the default way out, too', async () => {
		const warn = spyOn(console, 'warn').mockImplementation(() => {});
		try {
			await createEvalModel(endpoint, options)
				.complete(request)
				.catch(() => {});
			expect(warn.mock.calls).toEqual([['Assistant: <hidden> at <hidden> answered HTTP 500.']]);
		} finally {
			warn.mockRestore();
		}
	});
});

describe('withoutEndpoint', () => {
	it('hides the host where it stands alone', () => {
		expect(
			withoutEndpoint(endpoint, 'refused: model.example.org:1234, looked up model.example.org')
		).toBe('refused: <hidden>, looked up <hidden>');
	});

	it('hides an address that is no URL', () => {
		expect(withoutEndpoint({ url: 'model-box/v1', model: 'm1' }, 'model-box/v1 is invalid')).toBe(
			'<hidden> is invalid'
		);
	});
});
