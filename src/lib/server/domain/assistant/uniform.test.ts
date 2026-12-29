import { describe, expect, it } from 'bun:test';
import { DESCRIPTION_FORM_MAX, uniformPrompt } from '../../../assistant/uniform';
import { STOCK_DESCRIPTION_MAX } from '../../../gifts/stock';
import { inEnglish, phrase } from '../../../i18n/phrase';
import { InvalidGiftError } from '../gifts/gifts';
import { InvalidDescriptionFormError } from '../household/description-form';
import {
	AssistantAnswerUnreadableError,
	AssistantTimedOutError,
	AssistantUnreachableError,
	type CompletionRequest
} from './ports';
import { uniformDescription, type UniformDeps } from './uniform';

/** A model that keeps what it was asked and answers as scripted. */
function scripted(
	answer: (request: CompletionRequest) => unknown = () => ({ description: 'Kurz.' }),
	deadline = new AbortController()
) {
	const requests: CompletionRequest[] = [];
	const deps: UniformDeps = {
		model: {
			async complete(request) {
				requests.push(request);
				return answer(request);
			}
		},
		deadline: () => deadline.signal
	};
	return { deps, requests };
}

const call = (deps: UniformDeps, text = 'Ein Spiel ab 7', form = 'Kurz.') =>
	uniformDescription(deps, { text, form, signal: new AbortController().signal });

/** Ends only when the request's signal does, as a slow model would. */
const hangs = ({ signal }: CompletionRequest) =>
	new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));

describe('uniformDescription', () => {
	it('asks once with the form and the text, and nothing else', async () => {
		const { deps, requests } = scripted();
		expect(await call(deps, '  Zebraword\r\nsecond  ', 'Formword')).toBe('Kurz.');
		const expected = uniformPrompt('Formword', 'Zebraword\nsecond');
		expect(requests).toHaveLength(1);
		const { signal, ...sent } = requests[0]!;
		expect(sent).toEqual(expected);
		expect(sent.user).toBe('<text>\nZebraword\nsecond\n</text>');
		expect(signal.aborted).toBe(false);
	});

	it('hands back the checked, plain text', async () => {
		const { deps } = scripted(() => ({ description: '  Spiel  <ab> 7. ' }));
		expect(await call(deps)).toBe('Spiel ab 7.');
	});

	it.each<[NonNullable<AssistantAnswerUnreadableError['why']>, unknown]>([
		['number', { description: 'ab 99 Jahren' }],
		['link', { description: 'www.example' }],
		['long', { description: 'a'.repeat(STOCK_DESCRIPTION_MAX + 1) }],
		['unstated', { description: 'Alter nicht angegeben' }],
		['empty', { description: ' ' }],
		['empty', 'no JSON at all'],
		['empty', undefined]
	])('refuses an answer as unreadable and keeps why: %s', async (why, answer) => {
		const failed = await call(scripted(() => answer).deps).catch((error: unknown) => error);
		expect(failed).toBeInstanceOf(AssistantAnswerUnreadableError);
		expect((failed as AssistantAnswerUnreadableError).why).toBe(why);
	});

	it.each([new AssistantUnreachableError('down'), new AssistantTimedOutError()])(
		'passes the model’s failure on unchanged: %p',
		async (failure) => {
			const { deps } = scripted(() => Promise.reject(failure));
			await expect(call(deps)).rejects.toBe(failure);
		}
	);

	it('ends the call when the deadline fires', async () => {
		const deadline = new AbortController();
		const { deps } = scripted(hangs, deadline);
		const asked = call(deps);
		deadline.abort(new AssistantTimedOutError());
		await expect(asked).rejects.toBeInstanceOf(AssistantTimedOutError);
	});

	it('ends the call when the caller gives up', async () => {
		const browser = new AbortController();
		const { deps } = scripted(hangs);
		const asked = uniformDescription(deps, {
			text: 'x',
			form: 'y',
			signal: browser.signal
		});
		const gone = new Error('gone');
		browser.abort(gone);
		await expect(asked).rejects.toBe(gone);
	});

	it('takes a text and a form at their limits', async () => {
		const { deps, requests } = scripted();
		await call(deps, 'a'.repeat(STOCK_DESCRIPTION_MAX), 'b'.repeat(DESCRIPTION_FORM_MAX));
		expect(requests).toHaveLength(1);
	});

	it.each(['', ' \r\n ', 'a'.repeat(STOCK_DESCRIPTION_MAX + 1)])(
		'refuses the text %j before the model is asked',
		async (text) => {
			const { deps, requests } = scripted();
			const failed = await call(deps, text).catch((error: unknown) => error);
			expect(failed).toBeInstanceOf(InvalidGiftError);
			expect((failed as InvalidGiftError).message).toBe(
				inEnglish(phrase('errors.stock.longDescription', { max: STOCK_DESCRIPTION_MAX }))
			);
			expect(requests).toHaveLength(0);
		}
	);

	it('counts and sends the form trimmed, as a saved one is', async () => {
		const { deps, requests } = scripted();
		const form = 'b'.repeat(DESCRIPTION_FORM_MAX);
		await call(deps, 'x', `  ${form}\r\n`);
		expect(requests[0]!.system).toBe(uniformPrompt(form, 'x').system);
	});

	it('refuses a form over its limit before the model is asked', async () => {
		const { deps, requests } = scripted();
		const failed = await call(deps, 'x', 'b'.repeat(DESCRIPTION_FORM_MAX + 1)).catch(
			(error: unknown) => error
		);
		expect(failed).toBeInstanceOf(InvalidDescriptionFormError);
		expect((failed as InvalidDescriptionFormError).message).toBe(
			inEnglish(phrase('errors.form.long', { max: DESCRIPTION_FORM_MAX }))
		);
		expect(requests).toHaveLength(0);
	});
});
