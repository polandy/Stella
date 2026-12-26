import type { InteractionKind } from '../story/interaction-kinds';

// The kind of a contact log told from the words of the text (docs/dev/02 §2.28.14); no word fits, the member chooses.

/** In the order they win: a video call is a video, not a call. */
const WORDS: readonly [InteractionKind, RegExp][] = [
	['video', /(?<!\p{L})(video|facetime|zoom)(?!\p{L})/iu],
	['call', /(?<!\p{L})(phoned|called|telefoniert|angerufen)(?!\p{L})/iu],
	['message', /(?<!\p{L})(message|text|sms|chat|mail|geschrieben)(?!\p{L})/iu],
	['letter', /(?<!\p{L})(letter|card|brief|karte)(?!\p{L})/iu],
	['met', /(?<!\p{L})(visit|visited|besuch|besucht)(?!\p{L})/iu]
];

export const contactKindOf = (text: string): InteractionKind | null =>
	WORDS.find(([, words]) => words.test(text))?.[0] ?? null;
