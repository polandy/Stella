import { createHash, timingSafeEqual } from 'node:crypto';

// The optional one-time token that guards /setup on an instance exposed before its admin exists (docs/user/install.md).

const digest = (value: string) => createHash('sha256').update(value).digest();

/** True when no token is required (`expected` empty) or `given` equals it; compared in constant time. */
export function setupTokenAccepted(expected: string, given: string): boolean {
	if (expected === '') return true;
	return timingSafeEqual(digest(expected), digest(given));
}
