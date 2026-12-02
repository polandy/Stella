// `redirectTo` is attacker-controlled form data: anything but a path on this origin is discarded, never an open redirect (docs/dev/04 §4.7).

/** Where a missing or unsafe destination lands instead. */
export const FALLBACK_DESTINATION = '/';

/** A same-origin path, or `FALLBACK_DESTINATION`; only a single leading slash is a path, since "//evil.test" and "/\\evil.test" are host-relative. */
export function safeDestination(raw: unknown): string {
	if (typeof raw !== 'string') return FALLBACK_DESTINATION;
	if (!raw.startsWith('/')) return FALLBACK_DESTINATION;
	if (raw.startsWith('//') || raw.startsWith('/\\')) return FALLBACK_DESTINATION;
	return raw;
}
