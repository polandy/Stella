import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import {
	AssistantTimedOutError,
	AssistantUnreachableError,
	type LanguageModel
} from '#lib/server/domain/assistant/ports.js';
import type { AssistantTools } from '#lib/server/domain/assistant/tools.js';
import type { PersonContextReads } from '#lib/server/domain/contacts/person-context.js';
import { fakeOwnPeople } from '#lib/server/domain/shared/idea-on-person.fixture.js';
import { inMemoryContactDirectory, somebody } from '#lib/server/domain/testing/contacts.js';
import { answerOf, formOf, MEMBER, routeEvent } from '#lib/server/testing/index.js';
import { actions } from './+page.server';

// A model that is off or babbling is said in the reader's language with nothing saved (docs/dev/02 §2.28).

const t = createTranslator('en');
const directory = inMemoryContactDirectory([
	somebody('a1', 'Anna Müller', { firstName: 'Anna' }),
	somebody('a2', 'Anna Keller', { firstName: 'Anna' })
]);

async function sortItOut(form: FormData, model: LanguageModel | null) {
	const services = {
		assistant: model && {
			sortItOutDeps: { directory, model, tools, contextReads, ownPeople, deadline }
		}
	};
	return answerOf(actions.sortItOut!(routeEvent({ services, form })));
}

const ownPeople = fakeOwnPeople();
const contextReads: PersonContextReads = {
	listTiesOfVisibleTo: async () => [],
	listMembershipsOfVisibleTo: async () => []
};

const deadline = () => new AbortController().signal;

/** Tools that look nothing up and weigh nothing away. */
const tools: AssistantTools = {
	read: async () => ({ records: [] }),
	weigh: async (_viewer, proposals) => [...proposals]
};

const failing = (error: Error): LanguageModel => ({
	complete: async () => {
		throw error;
	}
});

const answering = (answer: unknown): LanguageModel => ({
	complete: async () => answer
});
/** A text with nothing to keep. */
const quiet = () => answering({ intent: 'moment', changes: [] });

describe('sortItOut', () => {
	it('hands the proposals back, settled by the people already linked', async () => {
		const answer = await sortItOut(
			formOf({ text: 'Anna wishes for a scarf.', named: ['a2', 'nobody'] }),
			answering({
				intent: 'change',
				changes: [{ action: 'gift_wish', person: 'Anna', text: 'a scarf' }]
			})
		);
		expect(answer).toEqual({
			kind: 'data',
			data: {
				sorted: {
					intent: 'change',
					notYet: [],
					people: [{ status: 'known', id: 'a2', written: 'Anna', candidateIds: ['a2', 'a1'] }],
					proposals: [
						{
							key: '0',
							kind: 'gift',
							person: { status: 'known', id: 'a2', written: 'Anna', candidateIds: ['a2', 'a1'] },
							text: 'a scarf',
							day: null,
							month: null,
							when: null,
							dateKind: null,
							given: false,
							occasion: null,
							age: null,
							birthYear: null,
							giver: null,
							previous: null,
							dated: null
						}
					],
					unread: 0,
					names: { a1: 'Anna Müller', a2: 'Anna Keller' },
					context: {}
				}
			}
		});
	});

	it('tells the lines from the signed-in member’s own person', async () => {
		const sibling = {
			contactId: 'a1',
			otherId: 'a2',
			otherName: 'Anna Keller',
			typeKey: 'sibling',
			side: 'forward' as const,
			label: 'Sibling',
			category: 'family' as const,
			sortOrder: 0,
			status: 'current',
			createdAt: 0
		};
		const services = {
			assistant: {
				sortItOutDeps: {
					directory,
					model: quiet(),
					tools,
					deadline,
					ownPeople,
					contextReads: { ...contextReads, listTiesOfVisibleTo: async () => [sibling] }
				}
			}
		};
		const answer = await answerOf(
			actions.sortItOut!(
				routeEvent({
					services,
					user: { ...MEMBER, selfContactId: 'a2' },
					form: formOf({ text: 'Anna' })
				})
			)
		);
		expect(answer).toMatchObject({
			data: { sorted: { context: { a1: { kind: 'tie', tie: { otherIsViewer: true } } } } }
		});
	});

	it('says the assistant is not reachable, and saves nothing', async () => {
		const answer = await sortItOut(
			formOf({ text: 'x' }),
			failing(new AssistantUnreachableError('HTTP 500'))
		);
		expect(answer).toEqual({
			kind: 'fail',
			status: 503,
			data: { assistantError: t('assistant.error.unreachable') }
		});
	});

	it('says the assistant took too long when it gave no answer in time, and saves nothing', async () => {
		const answer = await sortItOut(formOf({ text: 'x' }), failing(new AssistantTimedOutError()));
		expect(answer).toEqual({
			kind: 'fail',
			status: 503,
			data: { assistantError: t('assistant.error.timedOut') }
		});
		expect(t('assistant.error.timedOut')).toBe('The assistant took too long to answer.');
	});

	it('says an answer of the wrong shape could not be read', async () => {
		const answer = await sortItOut(formOf({ text: 'x' }), answering('Anna wishes for a scarf.'));
		expect(answer).toEqual({
			kind: 'fail',
			status: 502,
			data: { assistantError: t('assistant.error.unreadable') }
		});
	});

	it('sorts a text of 4,000 characters, the spaces around it and a browser’s line ends not counted', async () => {
		const text = `  ${'x'.repeat(1999)}\r\n${'x'.repeat(2000)}  `;
		const answer = await sortItOut(formOf({ text }), quiet());
		expect(answer.kind).toBe('data');
	});

	it('refuses a text of 4,001 characters without asking the model', async () => {
		const answer = await sortItOut(
			formOf({ text: 'x'.repeat(4001) }),
			failing(new Error('the model was asked'))
		);
		expect(answer).toEqual({
			kind: 'fail',
			status: 400,
			data: { assistantError: t('assistant.error.tooLong') }
		});
		expect(t('assistant.error.tooLong')).toBe(
			'Stella can read at most 4,000 characters. Shorten the text.'
		);
		expect(createTranslator('de')('assistant.error.tooLong')).toBe(
			'Stella kann höchstens 4.000 Zeichen lesen. Kürze den Text.'
		);
	});

	it('ends a request the browser aborted with 499, the model call aborted with it', async () => {
		const browser = new AbortController();
		const seen: AbortSignal[] = [];
		const model: LanguageModel = {
			...quiet(),
			complete: async ({ signal }) => {
				seen.push(signal);
				browser.abort();
				throw signal.reason;
			}
		};
		const event = routeEvent<Parameters<NonNullable<typeof actions.sortItOut>>[0]>({
			services: {
				assistant: { sortItOutDeps: { directory, model, tools, contextReads, ownPeople, deadline } }
			},
			form: formOf({ text: 'x' })
		});
		const request = new Request(event.request, { signal: browser.signal });
		const answer = await answerOf(actions.sortItOut!({ ...event, request }));
		expect(answer).toMatchObject({ kind: 'fail', status: 499 });
		expect(seen[0]?.aborted).toBe(true);
	});

	it('is not there on an instance without an assistant', async () => {
		expect(await sortItOut(formOf({ text: 'x' }), null)).toEqual({
			kind: 'error',
			status: 404,
			message: 'Not Found'
		});
	});

	it('lets nobody in who is not signed in', async () => {
		const answer = await answerOf(
			actions.sortItOut!(routeEvent({ services: {}, user: null, form: formOf({ text: 'x' }) }))
		);
		expect(answer).toEqual({ kind: 'redirect', status: 302, location: '/login' });
	});
});
