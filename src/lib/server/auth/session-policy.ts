// Sliding expiration (docs/dev/02 §2.1); `now` is passed in, nothing reads the clock.

/** How long a fresh or refreshed session stays valid: 30 days. */
export const SESSION_DURATION_MS = 1000 * 60 * 60 * 24 * 30;

export function newExpiry(now: number, durationMs: number = SESSION_DURATION_MS): number {
	return now + durationMs;
}

export type SessionValidation =
	| { status: 'expired' }
	/** Still valid; keep the expiry. */
	| { status: 'active'; expiresAt: number }
	/** Past halfway; extend to the returned expiry. */
	| { status: 'refresh'; expiresAt: number };

/** Expired, active, or due for a sliding refresh once past the halfway point. */
export function validateExpiry(
	session: { expiresAt: number },
	now: number,
	durationMs: number = SESSION_DURATION_MS
): SessionValidation {
	if (now >= session.expiresAt) {
		return { status: 'expired' };
	}
	const halfwayInstant = session.expiresAt - durationMs / 2;
	if (now >= halfwayInstant) {
		return { status: 'refresh', expiresAt: newExpiry(now, durationMs) };
	}
	return { status: 'active', expiresAt: session.expiresAt };
}
