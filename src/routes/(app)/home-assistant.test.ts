import { describe, expect, it } from 'bun:test';
import type { AssistantSummary } from '#lib/assistant/settings.js';
import { assistantFor } from './home-assistant';

// What Home's composer learns of the assistant: whether there is one, and one answer's limit (docs/dev/02 §2.28.1).

const http = (timeoutSeconds: number): AssistantSummary => ({
	mode: 'http',
	url: 'http://model.local',
	model: 'm',
	key: null,
	temperature: null,
	reasoningEffort: null,
	timeoutSeconds
});

describe('assistantFor', () => {
	const table: [string, { summary: AssistantSummary } | null, boolean, number][] = [
		['a household limit of 180', { summary: http(180) }, true, 180],
		['a household limit of 15', { summary: http(15) }, true, 15],
		['the demo', { summary: { mode: 'demo' } }, true, 60],
		['no assistant', null, false, 60]
	];
	for (const [name, assistant, offered, seconds] of table)
		it(`${name}: offered ${offered}, ${seconds} s`, () =>
			expect(assistantFor(assistant)).toEqual({ assistant: offered, assistantSeconds: seconds }));
});
