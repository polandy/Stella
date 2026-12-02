import type { Clock } from '../clock';

// In-memory failure counter for sign-in and setup (docs/dev/04 §4.7); it resets on restart, which is enough for one household's single process.

export interface AttemptLimiterOptions {
	clock: Clock;
	maxFailures: number;
	windowMs: number;
	/** Bound on remembered keys, so a flood of made-up addresses cannot grow the map without end. */
	maxKeys: number;
}

export interface AttemptLimiter {
	/** Seconds until the key may try again, or null while it still may. */
	retryAfterSeconds(key: string): number | null;
	recordFailure(key: string): void;
	clear(key: string): void;
}

interface Entry {
	failures: number;
	windowEndsAt: number;
}

/** Fixed window per key: the first failure opens it, `maxFailures` inside it block the key until it ends. */
export function createAttemptLimiter(options: AttemptLimiterOptions): AttemptLimiter {
	const { clock, maxFailures, windowMs, maxKeys } = options;
	const entries = new Map<string, Entry>();

	const live = (key: string): Entry | undefined => {
		const entry = entries.get(key);
		if (entry && entry.windowEndsAt <= clock.now()) {
			entries.delete(key);
			return undefined;
		}
		return entry;
	};

	return {
		retryAfterSeconds(key) {
			const entry = live(key);
			if (!entry || entry.failures < maxFailures) return null;
			return Math.max(1, Math.ceil((entry.windowEndsAt - clock.now()) / 1000));
		},
		recordFailure(key) {
			const entry = live(key);
			if (entry) {
				entry.failures += 1;
				return;
			}
			if (entries.size >= maxKeys) {
				for (const [k] of entries) live(k);
				// Still full: the oldest window goes (Map keeps insertion order).
				const oldest = entries.keys().next();
				if (entries.size >= maxKeys && !oldest.done) entries.delete(oldest.value);
			}
			entries.set(key, { failures: 1, windowEndsAt: clock.now() + windowMs });
		},
		clear(key) {
			entries.delete(key);
		}
	};
}

/** The documented limits (docs/user/install.md): per account and per client address, per 15 minutes. */
export const LOGIN_LIMITS = { account: 5, address: 20, windowMs: 15 * 60 * 1000 } as const;

export interface LoginThrottle {
	/** Seconds to wait, or null when the attempt may go ahead. */
	blockedFor(email: string, address: string): number | null;
	recordFailure(email: string, address: string): void;
	recordSuccess(email: string): void;
}

const MAX_KEYS = 10_000;

export function createLoginThrottle(clock: Clock): LoginThrottle {
	const accounts = createAttemptLimiter({
		clock,
		maxFailures: LOGIN_LIMITS.account,
		windowMs: LOGIN_LIMITS.windowMs,
		maxKeys: MAX_KEYS
	});
	const addresses = createAttemptLimiter({
		clock,
		maxFailures: LOGIN_LIMITS.address,
		windowMs: LOGIN_LIMITS.windowMs,
		maxKeys: MAX_KEYS
	});
	const accountKey = (email: string) => email.trim().toLowerCase();
	return {
		blockedFor(email, address) {
			const waits = [
				accounts.retryAfterSeconds(accountKey(email)),
				addresses.retryAfterSeconds(address)
			].filter((w): w is number => w !== null);
			return waits.length ? Math.max(...waits) : null;
		},
		recordFailure(email, address) {
			accounts.recordFailure(accountKey(email));
			addresses.recordFailure(address);
		},
		// The address keeps its count: one valid login must not wash a guessing run from the same place.
		recordSuccess(email) {
			accounts.clear(accountKey(email));
		}
	};
}

/** Wrong setup tokens per client address, so the token cannot be guessed at leisure. */
export function createSetupAttempts(clock: Clock): AttemptLimiter {
	return createAttemptLimiter({
		clock,
		maxFailures: LOGIN_LIMITS.address,
		windowMs: LOGIN_LIMITS.windowMs,
		maxKeys: MAX_KEYS
	});
}
