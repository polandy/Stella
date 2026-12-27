// A save the server turned away because the session ended (docs/dev/02 §2.1).

/** Where the guards send a visitor without a session. */
export const LOGIN_PATH = '/login';

export function answersSignedOut(result: { type: string; location?: string }): boolean {
	return result.type === 'redirect' && result.location === LOGIN_PATH;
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
