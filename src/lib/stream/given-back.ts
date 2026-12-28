import type { ComposerState } from './composer-state';
import { withStartedSince } from './left-composer';

// The draft of a save taken back goes to Home's composer, wherever the member is by then (docs/dev/02 §2.23); held in memory only.

type Take = (draft: ComposerState) => Promise<void>;

let home: Take | null = null;
let waiting: { userId: string; draft: ComposerState } | null = null;

/** Home takes drafts while it is on screen; returns how it stops. */
export function takeDrafts(take: Take): () => void {
	home = take;
	return () => {
		if (home === take) home = null;
	};
}

/** Gives `draft` to Home; when it is not on screen, `openHome` leads there. */
export async function giveBack(
	userId: string,
	draft: ComposerState,
	openHome: () => Promise<void>
): Promise<void> {
	if (home) return home(draft);
	const since = waiting?.userId === userId ? waiting.draft : null;
	waiting = { userId, draft: since ? withStartedSince(draft, since) : draft };
	await openHome();
}

/** What was given back before Home was there, once; another member's is forgotten. */
export function draftWaiting(userId: string): ComposerState | null {
	const held = waiting;
	waiting = null;
	return held?.userId === userId ? held.draft : null;
}
