import { describe, expect, it } from 'bun:test';
import { notConversing } from '#lib/server/domain/testing/models.js';
import { createTranslator } from '#lib/i18n/translate.js';
import type { AskRecord } from '#lib/assistant/ask-records.js';
import type { AskLookups } from '#lib/server/domain/assistant/ask.js';
import {
	AssistantUnreachableError,
	type LanguageModel
} from '#lib/server/domain/assistant/ports.js';
import { answerOf, formOf, routeEvent } from '#lib/server/testing/index.js';
import { actions } from './+page.server';

// The lookups run as the signed-in member; a model that is off or babbling is said in the reader's language (docs/dev/02 §2.28.8).

const t = createTranslator('en');
const fondue: AskRecord = {
	key: 'gift:g1',
	kind: 'gift',
	person: 'Lea Brunner',
	personId: 'c1',
	text: 'idea: A fondue set',
	label: 'A fondue set',
	day: null,
	href: '/contacts/c1#section-gifts',
	private: false
};

const deadline = () => new AbortController().signal;

const searchedBy: string[] = [];
const lookups: AskLookups = {
	person: async () => [],
	upcoming: async () => [],
	search: async (viewer, words) => {
		searchedBy.push(`${viewer.id} ${words}`);
		return [fondue];
	}
};

async function askOf(form: FormData, model: LanguageModel | null) {
	const services = { assistant: model && { askDeps: { model, lookups, deadline } } };
	return answerOf(actions.ask!(routeEvent({ services, form })));
}

/** A model that answers each round from `answers` in turn. */
function answering(...answers: unknown[]): LanguageModel {
	let round = 0;
	return {
		converse: notConversing,
		complete: async () => answers[Math.min(round++, answers.length - 1)]
	};
}

describe('ask', () => {
	it('answers from what it looked up as the member, with the cited records linked', async () => {
		searchedBy.length = 0;
		const answer = await askOf(
			formOf({ question: 'What does Lea wish for?' }),
			answering(
				{ lookups: [{ tool: 'search', argument: 'Lea' }], answer: '', sources: [] },
				{ lookups: [], answer: 'A fondue set [S1].', sources: ['S1'] }
			)
		);
		expect(searchedBy).toEqual(['u1 Lea']);
		expect(answer).toEqual({
			kind: 'data',
			data: {
				answer: {
					text: 'A fondue set.',
					sources: [
						{
							kind: 'gift',
							label: 'A fondue set',
							person: 'Lea Brunner',
							href: '/contacts/c1#section-gifts',
							private: false
						}
					],
					lookedUp: [{ tool: 'search', argument: 'Lea' }]
				}
			}
		});
	});

	it('has the answer written in the member’s interface language', async () => {
		const asked: string[] = [];
		const model: LanguageModel = {
			converse: notConversing,
			complete: async (request) => {
				asked.push(request.user);
				return { lookups: [], answer: 'Ein Fonduesett.', sources: [] };
			}
		};
		const services = { assistant: { askDeps: { model, lookups, deadline } } };
		const form = formOf({ question: 'What does Lea wish for?' });
		await answerOf(actions.ask!(routeEvent({ services, form, locale: 'de' })));
		expect(asked).toHaveLength(1);
		expect(asked[0].endsWith('Answer in German.')).toBe(true);
	});

	it('answers nothing to an empty question', async () => {
		expect(await askOf(formOf({ question: '  ' }), answering('x'))).toEqual({
			kind: 'data',
			data: { answer: null }
		});
	});

	it('says the assistant is not reachable', async () => {
		const answer = await askOf(formOf({ question: 'q' }), {
			converse: notConversing,
			complete: async () => {
				throw new AssistantUnreachableError('HTTP 500');
			}
		});
		expect(answer).toEqual({
			kind: 'fail',
			status: 503,
			data: { assistantError: t('assistant.error.unreachable') }
		});
	});

	it('says an answer that is no answer could not be read', async () => {
		expect(await askOf(formOf({ question: 'q' }), answering('Sure!'))).toEqual({
			kind: 'fail',
			status: 502,
			data: { assistantError: t('assistant.error.unreadable') }
		});
	});

	it('is not there on an instance without an assistant', async () => {
		expect(await askOf(formOf({ question: 'q' }), null)).toEqual({
			kind: 'error',
			status: 404,
			message: 'Not Found'
		});
	});

	it('lets nobody in who is not signed in', async () => {
		const answer = await answerOf(
			actions.ask!(routeEvent({ services: {}, user: null, form: formOf({ question: 'q' }) }))
		);
		expect(answer).toEqual({ kind: 'redirect', status: 302, location: '/login' });
	});
});

describe('ask, given up by the browser', () => {
	it('ends with 499, the model call aborted with it', async () => {
		const browser = new AbortController();
		const seen: AbortSignal[] = [];
		const model: LanguageModel = {
			converse: notConversing,
			complete: async ({ signal }) => {
				seen.push(signal);
				browser.abort();
				throw signal.reason;
			}
		};
		const event = routeEvent<Parameters<NonNullable<typeof actions.ask>>[0]>({
			services: { assistant: { askDeps: { model, lookups, deadline } } },
			form: formOf({ question: 'Lea?' })
		});
		const request = new Request(event.request, { signal: browser.signal });
		const answer = await answerOf(actions.ask!({ ...event, request }));
		expect(answer).toMatchObject({ kind: 'fail', status: 499 });
		expect(seen[0]?.aborted).toBe(true);
	});
});
