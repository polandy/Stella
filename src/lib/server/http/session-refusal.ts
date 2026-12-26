import { SESSION_REFUSED, SESSION_REFUSED_HEADER } from '#lib/pwa/member-binding.js';

/** Mark Stella's own 401 to a browser without a session, which is what empties the device (docs/dev/02 §2.18); a refused API token says nothing about a session. */
export function markSessionRefusal(
	answer: Response,
	asked: { signedIn: boolean; viaApi: boolean }
): void {
	if (answer.status !== 401 || asked.signedIn || asked.viaApi) return;
	answer.headers.set(SESSION_REFUSED_HEADER, SESSION_REFUSED);
}
