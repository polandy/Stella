/*
 * The link that carries a question to Home's composer in *Ask* mode, from the command palette
 * (docs/dev/02 §2.28.8). `compose` opens the composer on a phone too. Pure.
 */

const ASK_PARAM = 'ask';

export function askPath(question: string): string {
	return `/?compose&${ASK_PARAM}=${encodeURIComponent(question.trim())}`;
}

/** The question a Home link carries, or null when it carries none. */
export function askedIn(params: Pick<URLSearchParams, 'get'>): string | null {
	const question = params.get(ASK_PARAM)?.trim();
	return question ? question : null;
}
