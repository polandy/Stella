import { describe, expect, it } from 'bun:test';
import { DEFAULT_ASSISTANT_MODEL, readAssistantConfig, type RawAssistantSettings } from './config';

const off: RawAssistantSettings = {
	STELLA_ASSISTANT_URL: '',
	STELLA_ASSISTANT_MODEL: '',
	STELLA_ASSISTANT_API_KEY: '',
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
			apiKey: null
		});
		expect(DEFAULT_ASSISTANT_MODEL).toBe('qwen3:14b');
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
			apiKey: 'sk-1'
		});
	});

	it('refuses a model or a key without an address, without echoing the key', () => {
		const keyOnly = () => readAssistantConfig({ ...off, STELLA_ASSISTANT_API_KEY: 'sk-secret' });
		expect(keyOnly).toThrow(
			'Configuration error: STELLA_ASSISTANT_MODEL and STELLA_ASSISTANT_API_KEY need STELLA_ASSISTANT_URL.'
		);
		expect(() => readAssistantConfig({ ...off, STELLA_ASSISTANT_MODEL: 'qwen3:14b' })).toThrow(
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
