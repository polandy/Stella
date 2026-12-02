/*
 * The link that carries a question to Home's composer in *Ask* mode, from the command palette
 * (docs/dev/02 §2.28.8). `compose` opens the composer on a phone too. Pure.
 */

const ASK_PARAM = 'ask';

/** The longest question asked; it goes into every round's prompt. */
export const QUESTION_LIMIT = 500;

/** A question as it is asked: trimmed and cut at `QUESTION_LIMIT`. */
export function askable(question: string): string {
	return question.trim().slice(0, QUESTION_LIMIT).trim();
}

export function askPath(question: string): string {
	return `/?compose&${ASK_PARAM}=${encodeURIComponent(askable(question))}`;
}

/** The question a Home link carries, or null when it carries none. */
export function askedIn(params: Pick<URLSearchParams, 'get'>): string | null {
	const question = askable(params.get(ASK_PARAM) ?? '');
	return question ? question : null;
}
