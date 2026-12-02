import { createHash, randomBytes } from 'node:crypto';

// PKCE (RFC 7636) and the login nonce/state; only `deriveCodeChallenge` is pure.

/** 43 URL-safe chars. */
export function generateCodeVerifier(): string {
	return randomBytes(32).toString('base64url');
}

/** S256 of the verifier. */
export function deriveCodeChallenge(verifier: string): string {
	return createHash('sha256').update(verifier).digest('base64url');
}

/** Binds the callback to this request. */
export function generateState(): string {
	return randomBytes(16).toString('hex');
}

/** Binds the ID token to this request. */
export function generateNonce(): string {
	return randomBytes(16).toString('hex');
}
