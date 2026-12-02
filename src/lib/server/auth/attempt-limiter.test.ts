import { describe, expect, it } from 'bun:test';
import { createAttemptLimiter, createLoginThrottle, LOGIN_LIMITS } from './attempt-limiter';

function fakeClock(start = 1_000_000) {
	let t = start;
	return { now: () => t, advance: (ms: number) => (t += ms) };
}

describe('createAttemptLimiter', () => {
	const make = (clock = fakeClock(), maxKeys = 100) =>
		createAttemptLimiter({ clock, maxFailures: 3, windowMs: 60_000, maxKeys });

	it('lets a key through until its third failure, then names the wait in whole seconds', () => {
		const clock = fakeClock();
		const limiter = make(clock);
		limiter.recordFailure('a');
		limiter.recordFailure('a');
		expect(limiter.retryAfterSeconds('a')).toBeNull();
		limiter.recordFailure('a');
		expect(limiter.retryAfterSeconds('a')).toBe(60);
		clock.advance(30_500);
		expect(limiter.retryAfterSeconds('a')).toBe(30);
	});

	it('forgets a key once its window ends', () => {
		const clock = fakeClock();
		const limiter = make(clock);
		for (let i = 0; i < 3; i++) limiter.recordFailure('a');
		clock.advance(60_000);
		expect(limiter.retryAfterSeconds('a')).toBeNull();
		limiter.recordFailure('a');
		expect(limiter.retryAfterSeconds('a')).toBeNull();
	});

	it('keeps keys apart and clears one on request', () => {
		const limiter = make();
		for (let i = 0; i < 3; i++) limiter.recordFailure('a');
		expect(limiter.retryAfterSeconds('b')).toBeNull();
		limiter.clear('a');
		expect(limiter.retryAfterSeconds('a')).toBeNull();
	});

	it('drops the oldest key at the cap instead of growing', () => {
		const limiter = make(fakeClock(), 2);
		for (let i = 0; i < 3; i++) limiter.recordFailure('old');
		limiter.recordFailure('b');
		limiter.recordFailure('c');
		expect(limiter.retryAfterSeconds('old')).toBeNull();
	});
});

describe('createLoginThrottle', () => {
	it('blocks an account after its limit, whatever the address, and ignores e-mail case', () => {
		const throttle = createLoginThrottle(fakeClock());
		for (let i = 0; i < LOGIN_LIMITS.account; i++)
			throttle.recordFailure('Ada@X.test', `10.0.0.${i}`);
		expect(throttle.blockedFor('ada@x.test', '10.9.9.9')).toBe(LOGIN_LIMITS.windowMs / 1000);
		expect(throttle.blockedFor('bob@x.test', '10.9.9.9')).toBeNull();
	});

	it('blocks an address after its limit, whichever accounts it tried', () => {
		const throttle = createLoginThrottle(fakeClock());
		for (let i = 0; i < LOGIN_LIMITS.address; i++)
			throttle.recordFailure(`u${i}@x.test`, '10.0.0.1');
		expect(throttle.blockedFor('fresh@x.test', '10.0.0.1')).toBe(LOGIN_LIMITS.windowMs / 1000);
		expect(throttle.blockedFor('fresh@x.test', '10.0.0.2')).toBeNull();
	});

	it('a success clears the account but not the address', () => {
		const throttle = createLoginThrottle(fakeClock());
		for (let i = 0; i < LOGIN_LIMITS.account; i++) throttle.recordFailure('ada@x.test', '10.0.0.1');
		throttle.recordSuccess('ada@x.test');
		expect(throttle.blockedFor('ada@x.test', '10.0.0.2')).toBeNull();
		expect(throttle.blockedFor('ada@x.test', '10.0.0.1')).toBeNull();
	});
});
