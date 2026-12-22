import { createOpenAiCompatibleModel } from '../../src/lib/server/assistant/openai-compatible';
import type { LanguageModel } from '../../src/lib/server/domain/assistant/ports';

// The app's own adapter for the runner, and the one place that keeps the private endpoint out of everything printed: a build worker pastes this output into a PR.

/** Where the evaluation asks; neither value is ever printed. */
export interface Endpoint {
	url: string;
	model: string;
}

const HIDDEN = '<hidden>';

/** The text without the endpoint's address, in full or its host alone, and without the model's name. */
export function withoutEndpoint(endpoint: Endpoint, text: string): string {
	const hosts = URL.canParse(endpoint.url)
		? [new URL(endpoint.url).host, new URL(endpoint.url).hostname]
		: [];
	// Longest first, so the whole address goes before the host inside it.
	return [endpoint.url, ...hosts, endpoint.model]
		.filter((secret) => secret !== '')
		.sort((a, b) => b.length - a.length)
		.reduce((said, secret) => said.replaceAll(secret, HIDDEN), text);
}

export function createEvalModel(
	endpoint: Endpoint,
	options: Pick<
		Parameters<typeof createOpenAiCompatibleModel>[0],
		'reasoningEffort' | 'timeoutMs' | 'fetch'
	> & { print?: (message: string) => void }
): LanguageModel {
	const { print = (message: string) => console.warn(message), ...rest } = options;
	return createOpenAiCompatibleModel({
		...endpoint,
		...rest,
		apiKey: null,
		temperature: 0,
		log: (message) => print(withoutEndpoint(endpoint, message))
	});
}
