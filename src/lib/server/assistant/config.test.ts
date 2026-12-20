import { describe, expect, it } from 'bun:test';
import {
	assistantSummary,
	DEFAULT_ASSISTANT_MODEL,
	DEFAULT_ASSISTANT_TIMEOUT_SECONDS,
	readAssistantConfig,
	type RawAssistantSettings
} from './config';

const off: RawAssistantSettings = {
	STELLA_ASSISTANT_URL: '',
	STELLA_ASSISTANT_MODEL: '',
	STELLA_ASSISTANT_API_KEY: '',
	STELLA_ASSISTANT_TEMPERATURE: '',
	STELLA_ASSISTANT_REASONING_EFFORT: '',
	STELLA_ASSISTANT_TIMEOUT: '',
	STELLA_ASSISTANT_DEMO: false,
	SEED_DEMO: false
};

describe('readAssistantConfig', () => {
	it('is off when nothing is set', () => {
		expect(readAssistantConfig(off)).toBeNull();
	});

	it('takes the address without its trailing slash, and the documented model when none is named', () => {
		expect(
			readAssistantConfig({ ...off, STELLA_ASSISTANT_URL: 'http://coolermaster:11434/v1/' })
		).toEqual({
			mode: 'http',
			url: 'http://coolermaster:11434/v1',
			model: DEFAULT_ASSISTANT_MODEL,
			apiKey: null,
			temperature: 0,
			reasoningEffort: 'none',
			timeoutSeconds: 60
		});
		expect(DEFAULT_ASSISTANT_MODEL).toBe('gemma4:26b-a4b');
		expect(DEFAULT_ASSISTANT_TIMEOUT_SECONDS).toBe(60);
	});

	it('keeps a named model and a key', () => {
		expect(
			readAssistantConfig({
				...off,
				STELLA_ASSISTANT_URL: 'https://llm.example.com/v1',
				STELLA_ASSISTANT_MODEL: ' gpt-oss:20b ',
				STELLA_ASSISTANT_API_KEY: 'sk-1'
			})
		).toEqual({
			mode: 'http',
			url: 'https://llm.example.com/v1',
			model: 'gpt-oss:20b',
			apiKey: 'sk-1',
			temperature: 0,
			reasoningEffort: 'none',
			timeoutSeconds: 60
		});
	});

	it('takes a temperature and a reasoning effort, and `default` for sending neither', () => {
		const at = (temperature: string, effort: string) =>
			readAssistantConfig({
				...off,
				STELLA_ASSISTANT_URL: 'https://api.anthropic.com/v1',
				STELLA_ASSISTANT_TEMPERATURE: temperature,
				STELLA_ASSISTANT_REASONING_EFFORT: effort
			});
		expect(at('0.7', 'low')).toMatchObject({ temperature: 0.7, reasoningEffort: 'low' });
		expect(at('2', 'max')).toMatchObject({ temperature: 2, reasoningEffort: 'max' });
		expect(at('default', 'default')).toMatchObject({ temperature: null, reasoningEffort: null });
	});

	it('refuses a temperature or a reasoning effort it does not know', () => {
		const temperature = (value: string) => () =>
			readAssistantConfig({
				...off,
				STELLA_ASSISTANT_URL: 'http://coolermaster:11434/v1',
				STELLA_ASSISTANT_TEMPERATURE: value
			});
		const message =
			'Configuration error: STELLA_ASSISTANT_TEMPERATURE must be a number from 0 to 2, or default.';
		expect(temperature('2.5')).toThrow(message);
		expect(temperature('-1')).toThrow(message);
		expect(temperature('warm')).toThrow(message);
		expect(() =>
			readAssistantConfig({
				...off,
				STELLA_ASSISTANT_URL: 'http://coolermaster:11434/v1',
				STELLA_ASSISTANT_REASONING_EFFORT: 'off'
			})
		).toThrow(
			'Configuration error: STELLA_ASSISTANT_REASONING_EFFORT must be one of none, minimal, low, medium, high, xhigh, max, or default.'
		);
	});

	it('takes the timeout in whole seconds', () => {
		const at = (value: string) =>
			readAssistantConfig({
				...off,
				STELLA_ASSISTANT_URL: 'http://coolermaster:11434/v1',
				STELLA_ASSISTANT_TIMEOUT: value
			});
		expect(at(' 120 ')).toMatchObject({ timeoutSeconds: 120 });
		expect(at('1')).toMatchObject({ timeoutSeconds: 1 });
		expect(at('600')).toMatchObject({ timeoutSeconds: 600 });
	});

	it('refuses a timeout that is no whole number of seconds from 1 to 600', () => {
		const message =
			'Configuration error: STELLA_ASSISTANT_TIMEOUT must be whole seconds from 1 to 600.';
		for (const value of ['0', '601', '1.5', '-5', '60s', 'default'])
			expect(() =>
				readAssistantConfig({
					...off,
					STELLA_ASSISTANT_URL: 'http://coolermaster:11434/v1',
					STELLA_ASSISTANT_TIMEOUT: value
				})
			).toThrow(message);
	});

	it('refuses a model or a key without an address, without echoing the key', () => {
		const keyOnly = () => readAssistantConfig({ ...off, STELLA_ASSISTANT_API_KEY: 'sk-secret' });
		expect(keyOnly).toThrow(
			'Configuration error: the STELLA_ASSISTANT_* settings need STELLA_ASSISTANT_URL.'
		);
		expect(keyOnly).not.toThrow('sk-secret');
		for (const name of [
			'STELLA_ASSISTANT_MODEL',
			'STELLA_ASSISTANT_TEMPERATURE',
			'STELLA_ASSISTANT_REASONING_EFFORT',
			'STELLA_ASSISTANT_TIMEOUT'
		])
			expect(() => readAssistantConfig({ ...off, [name]: 'default' })).toThrow(
				'need STELLA_ASSISTANT_URL'
			);
	});

	it('refuses an address that is not http(s)', () => {
		expect(() =>
			readAssistantConfig({ ...off, STELLA_ASSISTANT_URL: 'coolermaster:11434' })
		).toThrow('Configuration error: STELLA_ASSISTANT_URL must be an http:// or https:// address.');
	});

	it('wires the scripted stand-in only beside the demo household, and never with a real model', () => {
		expect(readAssistantConfig({ ...off, STELLA_ASSISTANT_DEMO: true, SEED_DEMO: true })).toEqual({
			mode: 'demo'
		});
		expect(() => readAssistantConfig({ ...off, STELLA_ASSISTANT_DEMO: true })).toThrow(
			'Configuration error: STELLA_ASSISTANT_DEMO=true is for the demo household and needs SEED_DEMO=true.'
		);
		expect(() =>
			readAssistantConfig({
				...off,
				STELLA_ASSISTANT_DEMO: true,
				SEED_DEMO: true,
				STELLA_ASSISTANT_URL: 'http://coolermaster:11434/v1'
			})
		).toThrow(
			'Configuration error: STELLA_ASSISTANT_DEMO=true cannot be combined with STELLA_ASSISTANT_URL.'
		);
	});
});

describe('assistantSummary', () => {
	it('shows the address without a password, the model, the masked key and the tuning', () => {
		const config = readAssistantConfig({
			...off,
			STELLA_ASSISTANT_URL: 'https://user:hunter2@openrouter.ai/api/v1',
			STELLA_ASSISTANT_MODEL: 'openai/gpt-5.5',
			STELLA_ASSISTANT_API_KEY: 'sk-or-v1-0123456789abcdef0123456789abcdef',
			STELLA_ASSISTANT_TEMPERATURE: 'default',
			STELLA_ASSISTANT_TIMEOUT: '90'
		});
		if (!config) throw new Error('configured above');
		expect(assistantSummary(config)).toEqual({
			mode: 'http',
			url: 'https://openrouter.ai/api/v1',
			model: 'openai/gpt-5.5',
			key: 'sk-o••••cdef',
			temperature: null,
			reasoningEffort: 'none',
			timeoutSeconds: 90
		});
	});

	it('says no key when none is set, and keeps a local address as it is', () => {
		const config = readAssistantConfig({
			...off,
			STELLA_ASSISTANT_URL: 'http://coolermaster:11434/v1'
		});
		if (!config) throw new Error('configured above');
		expect(assistantSummary(config)).toMatchObject({
			url: 'http://coolermaster:11434/v1',
			key: null
		});
	});

	it('names the demo stand-in as such', () => {
		expect(assistantSummary({ mode: 'demo' })).toEqual({ mode: 'demo' });
	});
});
