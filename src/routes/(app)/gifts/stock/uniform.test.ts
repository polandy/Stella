import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import { createDemoModel } from '#lib/server/assistant/demo-model.js';
import {
	AssistantUnreachableError,
	type CompletionRequest,
	type LanguageModel
} from '#lib/server/domain/assistant/ports.js';
import {
	answerOf,
	formOf,
	MEMBER,
	routeEvent,
	type FakeServices
} from '#lib/server/testing/index.js';
import { actions, load } from './+page.server';

// *Use our form* at the edge: the household's own form or the default, and every failure as its status.

const t = createTranslator('en');

/** A wiring whose model notes what it is asked; forms are kept by household. */
function wiring(model: LanguageModel = createDemoModel(), forms: Record<string, string> = {}) {
	const asked: CompletionRequest[] = [];
	const services: FakeServices = {
		assistant: {
			uniformDeps: {
				model: {
					complete: (request) => {
						asked.push(request);
						return model.complete(request);
					}
				},
				deadline: () => new AbortController().signal
			}
		},
		household: {
			descriptionFormDeps: {
				households: {
					descriptionFormOf: async (householdId) => forms[householdId] ?? null,
					saveDescriptionForm: async () => {
						throw new Error('nothing is stored by a rewrite');
					}
				}
			}
		}
	};
	return { asked, services };
}

const post = (services: FakeServices, text: string) =>
	answerOf(actions.uniform(routeEvent({ services, params: {}, form: formOf({ text }) })));

const failing = (error: Error): LanguageModel => ({
	complete: async () => {
		throw error;
	}
});

describe('uniform', () => {
	it('answers the rewritten text, in the default form while none is saved', async () => {
		const { asked, services } = wiring();
		expect(await post(services, 'A card game. Very funny!')).toEqual({
			kind: 'data',
			data: { uniform: 'A card game.' }
		});
		expect(asked[0]!.system).toContain(t('assistant.form.default'));
	});

	it('takes the default in the member’s own language', async () => {
		const { asked, services } = wiring();
		const event = { services, params: {}, form: formOf({ text: 'Ein Spiel.' }) };
		await answerOf(actions.uniform(routeEvent({ ...event, locale: 'de' })));
		expect(asked[0]!.system).toContain(createTranslator('de')('assistant.form.default'));
		expect(asked[0]!.system).not.toContain(t('assistant.form.default'));
	});

	it('uses the form of the viewer’s household and never another one', async () => {
		const { asked, services } = wiring(createDemoModel(), {
			[MEMBER.householdId]: 'OUR FORM',
			other: 'THEIR FORM'
		});
		await post(services, 'A card game.');
		expect(asked[0]!.system).toContain('OUR FORM');
		expect(asked[0]!.system).not.toContain('THEIR FORM');
	});

	it('refuses 601 characters and an empty text without asking the model', async () => {
		const { asked, services } = wiring();
		for (const text of ['a'.repeat(601), '  '])
			expect(await post(services, text)).toEqual({
				kind: 'fail',
				status: 400,
				data: { assistantError: t('errors.stock.longDescription', { max: 600 }) }
			});
		expect(asked).toEqual([]);
	});

	it('takes exactly 600 characters, a posted line break counting once', async () => {
		const { services } = wiring();
		const text = `${'a'.repeat(299)}\r\n${'b'.repeat(300)}`;
		expect((await post(services, text)).kind).toBe('data');
	});

	it('answers 504 for a slow model, 502 for a refused answer and 503 for one unreachable', async () => {
		expect(await post(wiring().services, 'Slow. [demo: too slow]')).toEqual({
			kind: 'fail',
			status: 504,
			data: { assistantError: t('assistant.error.timedOut') }
		});
		expect(await post(wiring().services, 'Bad. [demo: nonsense]')).toEqual({
			kind: 'fail',
			status: 502,
			data: { assistantError: t('assistant.error.unreadable') }
		});
		const down = wiring(failing(new AssistantUnreachableError('refused')));
		expect(await post(down.services, 'A card game.')).toEqual({
			kind: 'fail',
			status: 503,
			data: { assistantError: t('assistant.error.unreachable') }
		});
	});

	it('is not there without an assistant', async () => {
		expect(await post({ assistant: null }, 'A card game.')).toMatchObject({
			kind: 'error',
			status: 404
		});
	});
});

describe('the stock page’s assistant host', () => {
	const loaded = async (assistant: NonNullable<FakeServices['assistant']> | null) => {
		const none = async () => [];
		const services: FakeServices = {
			assistant,
			people: {
				contactDirectoryDeps: {
					directory: { listDepartedIdsVisibleTo: async () => ['died'] }
				} as never
			},
			gifts: {
				stockDeps: { stock: { listVisibleTo: none, piecesVisibleTo: none } } as never,
				stockCodeDeps: { productSources: null } as never,
				giftDeps: {
					gifts: { listPlacesVisibleTo: none, listStoredPlacesVisibleTo: none },
					ownPeople: { membersOwnPeople: none }
				} as never
			}
		};
		const data = await load(routeEvent({ services, params: {} }));
		return data as { assistantHost: string | null; departedIds: string[] };
	};
	const hostFor = async (assistant: NonNullable<FakeServices['assistant']> | null) =>
		(await loaded(assistant)).assistantHost;

	it('hands the assign sheet who died, to leave out of its coming-up list', async () => {
		expect((await loaded(null)).departedIds).toEqual(['died']);
	});
	const http = {
		mode: 'http' as const,
		url: 'http://nas.home.arpa:11434/v1',
		model: 'm',
		key: null,
		temperature: null,
		reasoningEffort: null,
		timeoutSeconds: 60
	};

	it('is the host of the configured address, demo for the stand-in, null without one', async () => {
		expect(await hostFor({ summary: http })).toBe('nas.home.arpa:11434');
		expect(await hostFor({ summary: { mode: 'demo' } })).toBe('demo');
		expect(await hostFor(null)).toBeNull();
	});
});
