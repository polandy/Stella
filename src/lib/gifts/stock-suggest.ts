import { SLOW_HINT_AFTER_MS } from '../assistant/waiting';
import { ACTION_HEADER } from '../undo/submit-action';
import type { StockOccasion } from './stock-assign';

// What the assistant suggests from the stock, as the browser asks for it and says it (docs/dev/02 §2.28.18); the request and the result reader are injected.

/** One suggestion: a person and an item that go together, and why. */
export interface StockSuggestion {
	contactId: string;
	stockItemId: string;
	/** In the member's language. */
	reason: string;
	/** What *Assign…* starts with, and the day it falls on. */
	occasion: StockOccasion;
	on: string | null;
}

export interface StockSuggestions {
	cards: StockSuggestion[];
	/** Matches the model gave that Stella does not show. */
	leftOut: number;
}

/** Whom or what is asked about. */
export type SuggestAbout = { stockItemId: string } | { contactId: string };

export type SuggestState =
	| { phase: 'idle' }
	| { phase: 'reading' }
	| ({ phase: 'done' } & StockSuggestions)
	/** In the server's words, null when the request did not get through. */
	| { phase: 'failed'; message: string | null };

export interface StockSuggestCall {
	fetch(
		url: string,
		init: { method: 'POST'; body: FormData; headers: Record<string, string>; signal: AbortSignal }
	): Promise<Response>;
	/** Reads a form action's answer, SvelteKit's `deserialize`. */
	read(text: string): { type: string; data?: Record<string, unknown> };
}

const suggestionsIn = (value: unknown): value is StockSuggestions =>
	typeof value === 'object' && value !== null && 'cards' in value && Array.isArray(value.cards);

/** Asks once; idle again when it was given up. */
export async function postStockSuggest(
	deps: StockSuggestCall,
	about: SuggestAbout,
	signal: AbortSignal
): Promise<SuggestState> {
	const body = new FormData();
	for (const [name, id] of Object.entries(about)) body.set(name, id);
	try {
		const response = await deps.fetch('/gifts/stock?/suggest', {
			method: 'POST',
			body,
			headers: { [ACTION_HEADER]: 'true' },
			signal
		});
		const { type, data } = deps.read(await response.text());
		if (signal.aborted) return { phase: 'idle' };
		if (type === 'success' && suggestionsIn(data?.suggestions))
			return { phase: 'done', ...data.suggestions };
		const message = type === 'failure' ? data?.assistantError : null;
		return { phase: 'failed', message: typeof message === 'string' ? message : null };
	} catch {
		return signal.aborted ? { phase: 'idle' } : { phase: 'failed', message: null };
	}
}

export type SuggestNote =
	| { kind: 'reading' }
	| { kind: 'still'; seconds: number }
	| { kind: 'none' }
	| { kind: 'leftOut'; count: number }
	| { kind: 'failed'; message: string | null };

/** What the section says beside its cards; null when it has nothing to say. */
export function suggestNote(state: SuggestState, elapsedMs: number): SuggestNote | null {
	switch (state.phase) {
		case 'idle':
			return null;
		case 'reading':
			return elapsedMs < SLOW_HINT_AFTER_MS
				? { kind: 'reading' }
				: { kind: 'still', seconds: Math.floor(elapsedMs / 1000) };
		case 'failed':
			return { kind: 'failed', message: state.message };
		case 'done':
			if (state.cards.length === 0) return { kind: 'none' };
			return state.leftOut > 0 ? { kind: 'leftOut', count: state.leftOut } : null;
	}
}
