import { readActionAnswer } from '../undo/submit-action';

// A save the server turned away because the session ended (docs/dev/02 §2.1).

export function answersSignedOut(result: { type: string; location?: string }): boolean {
	return readActionAnswer(result) !== result;
}

// Module state is safe here: only the browser subscribes and announces.
const listeners = new Set<() => void>();

/** Returns the unsubscribe. */
export function onSessionEnded(listener: () => void): () => void {
	listeners.add(listener);
	return () => void listeners.delete(listener);
}

export function announceSessionEnded(): void {
	for (const listener of listeners) listener();
}
