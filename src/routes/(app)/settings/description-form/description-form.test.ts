import { describe, expect, it } from 'bun:test';
import { createTranslator } from '#lib/i18n/translate.js';
import type { AuthUser } from '#lib/server/auth/accounts.js';
import { createDemoModel, DEMO_TOO_SLOW_CUE } from '#lib/server/assistant/demo-model.js';
import {
	AssistantAnswerUnreadableError,
	AssistantUnreachableError,
	type LanguageModel
} from '#lib/server/domain/assistant/ports.js';
import {
	answerOf,
	formOf,
	MEMBER,
	routeEvent,
	type EdgeAnswer
} from '#lib/server/testing/index.js';
import type { Locale } from '#lib/i18n/locales.js';
import type { AssistantSummary } from '#lib/assistant/settings.js';
import { actions, load } from './+page.server';

const ADMIN: AuthUser = { ...MEMBER, id: 'a1', role: 'admin', name: 'Admin' };
const en = createTranslator('en');
const de = createTranslator('de');
const EXAMPLE = 'A tower of 48 blocks. Grab it now!';
const DEMO: AssistantSummary = { mode: 'demo' };

interface Setup {
	stored?: string | null;
	user?: AuthUser;
	locale?: Locale;
	model?: LanguageModel | null;
}

/** An instance with one household's form, its saves and the model's requests kept for the test. */
function instance({ stored = null, user = ADMIN, locale = 'en', model }: Setup = {}) {
	const saved: (string | null)[] = [];
	const asked: { system: string; user: string }[] = [];
	const demo = createDemoModel();
	const counting: LanguageModel = {
		complete: (request) => {
			asked.push({ system: request.system, user: request.user });
			return (model ?? demo).complete(request);
		}
	};
	const services = {
		assistant:
			model === null
				? null
				: {
						uniformDeps: { model: counting, deadline: () => new AbortController().signal },
						summary: DEMO
					},
		household: {
			descriptionFormDeps: {
				households: {
					descriptionFormOf: async () => stored,
					saveDescriptionForm: async (_: string, form: string | null) => {
						saved.push(form);
					}
				}
			}
		}
	};
	const event = (fields?: Record<string, string>) =>
		routeEvent<never>({
			services,
			user,
			locale,
			...(fields ? { form: formOf(fields) } : {})
		});
	return {
		saved,
		asked,
		load: () => answerOf(load(event())),
		save: (form: string) => answerOf(actions.save!(event({ form }))),
		try: (form: string, example = EXAMPLE) => answerOf(actions.try!(event({ form, example })))
	};
}

const refused = (status: number, data: unknown): EdgeAnswer => ({ kind: 'fail', status, data });

describe('the page of the description form: load', () => {
	it.each(['en', 'de'] as const)(
		'shows the default of the %s reader while unset',
		async (locale) => {
			const fallback = createTranslator(locale)('assistant.form.default');
			expect(await instance({ locale }).load()).toEqual({
				kind: 'data',
				data: { form: fallback, fallback, isDefault: true, isAdmin: true, summary: DEMO }
			});
		}
	);

	it('shows a member the saved form, as no admin', async () => {
		expect(await instance({ stored: 'Short.', user: MEMBER }).load()).toEqual({
			kind: 'data',
			data: {
				form: 'Short.',
				fallback: en('assistant.form.default'),
				isDefault: false,
				isAdmin: false,
				summary: DEMO
			}
		});
	});

	it('is no page without an assistant, and takes no post', async () => {
		const none = instance({ model: null });
		const notFound: EdgeAnswer = { kind: 'error', status: 404, message: 'Not Found' };
		expect(await none.load()).toEqual(notFound);
		expect(await none.save('Short.')).toEqual(notFound);
		expect(await none.try('Short.')).toEqual(notFound);
		expect(none.saved).toEqual([]);
	});
});

describe('the page of the description form: save', () => {
	it('stores another text', async () => {
		const at = instance();
		expect(await at.save('  Short.\r\nPlain. ')).toEqual({ kind: 'data', data: { saved: true } });
		expect(at.saved).toEqual(['Short.\nPlain.']);
	});

	it('stores the default of the admin’s language as none, however it breaks lines', async () => {
		const at = instance({ stored: 'Short.', locale: 'de' });
		await at.save(`${de('assistant.form.default').replaceAll('\n', '\r\n')}\r\n`);
		expect(at.saved).toEqual([null]);
	});

	it('stores the default of another language as typed', async () => {
		const at = instance({ locale: 'en' });
		await at.save(de('assistant.form.default'));
		expect(at.saved).toEqual([de('assistant.form.default')]);
	});

	it('takes exactly 1000 characters', async () => {
		const at = instance();
		await at.save('x'.repeat(1000));
		expect(at.saved).toEqual(['x'.repeat(1000)]);
	});

	it('refuses 1001 characters and hands the typed text back', async () => {
		const at = instance();
		const typed = 'x'.repeat(1001);
		expect(await at.save(typed)).toEqual(
			refused(400, { saveError: en('errors.form.long', { max: 1000 }), form: typed })
		);
		expect(at.saved).toEqual([]);
	});

	it('refuses a form of line breaks only', async () => {
		const at = instance({ locale: 'de' });
		expect(await at.save('\n\n')).toEqual(
			refused(400, { saveError: de('errors.form.empty'), form: '\n\n' })
		);
		expect(at.saved).toEqual([]);
	});

	it('is an admin’s alone', async () => {
		const at = instance({ user: MEMBER });
		expect(await at.save('Short.')).toEqual({
			kind: 'error',
			status: 403,
			message: en('errors.admin.only')
		});
		expect(at.saved).toEqual([]);
	});
});

describe('the page of the description form: try', () => {
	it('tries the posted form, not the stored one, and stores nothing', async () => {
		const at = instance({ stored: 'The stored one.' });
		expect(await at.try('The posted one.')).toEqual({
			kind: 'data',
			data: { tried: { text: 'A tower of 48 blocks.', seconds: 1 } }
		});
		expect(at.asked).toHaveLength(1);
		expect(at.asked[0]!.system).toContain('<form>\nThe posted one.\n</form>');
		expect(at.asked[0]!.system).not.toContain('The stored one.');
		expect(at.asked[0]!.user).toBe(`<text>\n${EXAMPLE}\n</text>`);
		expect(at.saved).toEqual([]);
	});

	it('is an admin’s alone, and asks no model for a member', async () => {
		const at = instance({ user: MEMBER });
		expect(await at.try('Short.')).toMatchObject({ kind: 'error', status: 403 });
		expect(at.asked).toEqual([]);
	});

	it.each([
		['number', 'ab 99 Jahren', 'assistant.form.try.why.number'],
		['empty', '', 'assistant.form.try.why.empty'],
		['link', 'See www.example.org', 'assistant.form.try.why.link'],
		['unstated', 'Age not stated.', 'assistant.form.try.why.unstated']
	] as const)('says why an answer is refused: %s', async (_, description, key) => {
		const at = instance({ model: { complete: async () => ({ description }) } });
		expect(await at.try('Short.')).toEqual(refused(502, { assistantError: en(key) }));
	});

	it('says an answer was too long, with the limit', async () => {
		const at = instance({
			locale: 'de',
			model: { complete: async () => ({ description: 'x'.repeat(601) }) }
		});
		expect(await at.try('Kurz.')).toEqual(
			refused(502, { assistantError: de('assistant.form.try.why.long', { max: 600 }) })
		);
	});

	it('says shortly that an answer without a reason could not be read', async () => {
		const at = instance({
			locale: 'de',
			model: {
				complete: async () => {
					throw new AssistantAnswerUnreadableError();
				}
			}
		});
		expect(await at.try('Kurz.')).toEqual(
			refused(502, { assistantError: de('assistant.form.try.why.unreadable') })
		);
	});

	it('plays the stand-in’s refusal of a number', async () => {
		expect(await instance().try('Short.', 'A kite. [demo: nonsense]')).toEqual(
			refused(502, { assistantError: en('assistant.form.try.why.number') })
		);
	});

	it('says a slow model and an unreachable one', async () => {
		expect(await instance().try('Short.', `A kite ${DEMO_TOO_SLOW_CUE}`)).toEqual(
			refused(503, { assistantError: en('assistant.error.timedOut') })
		);
		const off = instance({
			model: {
				complete: async () => {
					throw new AssistantUnreachableError('off');
				}
			}
		});
		expect(await off.try('Short.')).toEqual(
			refused(503, { assistantError: en('assistant.error.unreachable') })
		);
	});

	it.each([
		['an empty form', '\n\n', EXAMPLE, en('errors.form.empty')],
		['a form too long', 'x'.repeat(1001), EXAMPLE, en('errors.form.long', { max: 1000 })],
		['an empty text', 'Short.', '  ', en('errors.stock.longDescription', { max: 600 })],
		['a text too long', 'Short.', 'x'.repeat(601), en('errors.stock.longDescription', { max: 600 })]
	])('refuses %s before the model is asked', async (_, form, example, message) => {
		const at = instance();
		expect(await at.try(form, example)).toEqual(refused(400, { tryError: message }));
		expect(at.asked).toEqual([]);
	});
});
