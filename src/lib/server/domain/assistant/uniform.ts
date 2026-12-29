import { DESCRIPTION_FORM_MAX, readUniform, uniformPrompt } from '../../../assistant/uniform';
import { descriptionText, STOCK_DESCRIPTION_MAX } from '../../../gifts/stock';
import { phrase } from '../../../i18n/phrase';
import { InvalidGiftError } from '../gifts/gifts';
import { InvalidDescriptionFormError } from '../household/description-form';
import { AssistantAnswerUnreadableError, type LanguageModel } from './ports';

// A description rewritten into the household's form (docs/dev/02 §2.28.17): one call, nothing stored or logged.

/** No repository, lookup or viewer: the model can be told nothing but the form and the text. */
export interface UniformDeps {
	model: LanguageModel;
	/** A new signal that fires when one request's time is up. */
	deadline: () => AbortSignal;
}

export interface UniformInput {
	text: string;
	form: string;
	/** Fires when the browser gives the request up. */
	signal: AbortSignal;
}

export async function uniformDescription(
	deps: UniformDeps,
	{ text, form, signal }: UniformInput
): Promise<string> {
	const source = descriptionText(text);
	if (source === null || source.length > STOCK_DESCRIPTION_MAX) {
		throw new InvalidGiftError(
			phrase('errors.stock.longDescription', { max: STOCK_DESCRIPTION_MAX })
		);
	}
	// A posted textarea breaks lines with CRLF; the page counts one character for each.
	const wished = form.replaceAll('\r\n', '\n');
	if (wished.length > DESCRIPTION_FORM_MAX) {
		throw new InvalidDescriptionFormError(
			phrase('errors.form.long', { max: DESCRIPTION_FORM_MAX })
		);
	}
	const answer = await deps.model.complete({
		...uniformPrompt(wished, source),
		signal: AbortSignal.any([signal, deps.deadline()])
	});
	const reading = readUniform(answer, source);
	if (!reading.ok) throw new AssistantAnswerUnreadableError(reading.why);
	return reading.text;
}
