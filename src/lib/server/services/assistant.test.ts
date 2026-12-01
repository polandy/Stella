import { describe, expect, it } from 'bun:test';
import { inMemoryContactDirectory, somebody } from '../domain/testing/contacts';
import { sortItOut } from '../domain/assistant/sort-it-out';
import { createAssistantServices } from './assistant';

/*
 * The assistant group of the composition root (docs/dev/08 §8.3): without a configured model it
 * is null, so the button appears nowhere; in the demo it sorts with the scripted stand-in.
 */

const directory = inMemoryContactDirectory([somebody('t1', 'Tom Brunner', { firstName: 'Tom' })]);
const viewer = { id: 'u', householdId: 'h' };

describe('createAssistantServices', () => {
	it('is null without a configured model', () => {
		expect(createAssistantServices({ config: { assistant: null }, directory })).toBeNull();
	});

	it('sorts with the scripted stand-in in the demo', async () => {
		const services = createAssistantServices({
			config: { assistant: { mode: 'demo' } },
			directory
		});
		const sorted = await sortItOut(services!.sortItOutDeps, viewer, {
			text: 'Tom wishes for a scarf.',
			named: [],
			today: '2026-12-01'
		});
		expect(sorted.proposals).toMatchObject([
			{ kind: 'gift', text: 'a scarf', person: { status: 'known', id: 't1' } }
		]);
	});

	it('hands Settings the configuration with the key masked, never the key itself', () => {
		const services = createAssistantServices({
			config: {
				assistant: {
					mode: 'http',
					url: 'https://openrouter.ai/api/v1',
					model: 'openai/gpt-5.5',
					apiKey: 'sk-or-v1-0123456789abcdef0123456789abcdef',
					temperature: 0,
					reasoningEffort: 'none'
				}
			},
			directory
		});
		expect(services?.summary).toEqual({
			mode: 'http',
			url: 'https://openrouter.ai/api/v1',
			model: 'openai/gpt-5.5',
			key: 'sk-o••••cdef',
			temperature: 0,
			reasoningEffort: 'none'
		});
		expect(JSON.stringify(services?.summary)).not.toContain('0123456789');
	});
});
