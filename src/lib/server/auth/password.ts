// Bun's built-in Argon2id (docs/dev/04 §4.2), so there is no native dependency to compile.

/** How every hash this module writes begins — the algorithm is readable from the hash. */
export const ARGON2ID_PREFIX = '$argon2id$';

/** Argon2id, random salt. */
export async function hashPassword(password: string): Promise<string> {
	return Bun.password.hash(password, { algorithm: 'argon2id' });
}

/** Only for startup work that cannot await (the demo seed's synchronous transaction); requests use {@link hashPassword}. */
export function hashPasswordSync(password: string): string {
	return Bun.password.hashSync(password, { algorithm: 'argon2id' });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
	return Bun.password.verify(password, hash);
}
