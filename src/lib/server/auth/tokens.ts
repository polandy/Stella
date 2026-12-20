import { createHash, randomBytes } from 'node:crypto';

// Only the token's SHA-256 is stored, so a database leak cannot be replayed as a live session.

/** 24 bytes, 48 hex chars. */
const TOKEN_BYTES = 24;

/** The raw secret, never stored as-is. */
export function generateSessionToken(): string {
	return randomBytes(TOKEN_BYTES).toString('hex');
}

/** The stored session id. SHA-256 and no slow password hash: the input is 192 random bits, nothing to guess. */
export function hashSessionToken(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}
