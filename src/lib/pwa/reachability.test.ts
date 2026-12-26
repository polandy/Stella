import { describe, expect, it } from 'bun:test';
import { SESSION_REFUSED, SESSION_REFUSED_HEADER } from './member-binding';
import {
	CHECK_REACHABILITY,
	REPORT_REACHABILITY,
	checkMessage,
	isReachabilityReport,
	readCheck,
	loginAsked,
	standingFromAnswer,
	standingFromCheck,
	standingFromRetry
} from './reachability';

// The message channel is shared, so the guard stops a stray message raising or, worse, clearing the offline banner.

describe('a reachability report', () => {
	it('is recognised when the worker sends one', () => {
		expect(isReachabilityReport({ type: REPORT_REACHABILITY, reachable: false, keptAt: 1 })).toBe(
			true
		);
		expect(isReachabilityReport({ type: REPORT_REACHABILITY, reachable: true, keptAt: null })).toBe(
			true
		);
	});

	it('is rejected when it says the page was kept at something that is not a time', () => {
		expect(
			isReachabilityReport({ type: REPORT_REACHABILITY, reachable: false, keptAt: 'yesterday' })
		).toBe(false);
	});

	it('still counts from a worker older than the age of a copy, as a report of no known age', () => {
		// During an update the new page can still hear the old worker; rejecting its report would hide the offline line.
		expect(isReachabilityReport({ type: REPORT_REACHABILITY, reachable: false })).toBe(true);
	});

	it('may say that a sign-in is needed, and is rejected when that is no yes or no', () => {
		const report = { type: REPORT_REACHABILITY, reachable: false };
		expect(isReachabilityReport({ ...report, signInNeeded: true })).toBe(true);
		expect(isReachabilityReport({ ...report, signInNeeded: 'yes' })).toBe(false);
	});

	it('is not confused with another message on the same channel', () => {
		expect(isReachabilityReport({ type: 'workbox-broadcast', reachable: true, keptAt: null })).toBe(
			false
		);
		expect(isReachabilityReport('stella:reachability')).toBe(false);
	});

	it('is rejected when it does not actually say anything', () => {
		expect(isReachabilityReport({ type: REPORT_REACHABILITY })).toBe(false);
		expect(isReachabilityReport({ type: REPORT_REACHABILITY, reachable: 'no' })).toBe(false);
		expect(isReachabilityReport(null)).toBe(false);
		expect(isReachabilityReport(undefined)).toBe(false);
	});
});

const stella = {
	ok: true,
	status: 200,
	type: 'basic' as const,
	redirected: false,
	headers: new Headers(),
	body: { status: 'ok' } as unknown
};
const ownRefusal = {
	...stella,
	ok: false,
	status: 401,
	headers: new Headers({ [SESSION_REFUSED_HEADER]: SESSION_REFUSED })
};
const foreignRefusal = { ...stella, ok: false, status: 401, body: null };
/** A redirect the worker asked not to follow. */
const heldRedirect = {
	...stella,
	ok: false,
	status: 0,
	type: 'opaqueredirect' as const,
	body: null
};

// A check runs when something changed with no request to notice it: network dropped, app back in view.
describe('what a reachability check concludes', () => {
	const check = (answer: typeof stella | typeof heldRedirect | null) =>
		standingFromCheck({ deviceOnline: true, answer });

	it('says reachable when Stella answers its health check', () => {
		expect(check(stella)).toBe('reachable');
	});

	it('says out of reach at once when the device itself has no network, whatever answered', () => {
		expect(standingFromCheck({ deviceOnline: false, answer: stella })).toBe('offline');
		expect(standingFromCheck({ deviceOnline: false, answer: heldRedirect })).toBe('offline');
	});

	it('says out of reach when nothing answered in time', () => {
		expect(check(null)).toBe('offline');
	});

	it('says out of reach when Stella answers with an error', () => {
		expect(check({ ...stella, ok: false, status: 503, body: null })).toBe('offline');
	});

	it('does not take a login page of a foreign network for Stella', () => {
		// A captive portal answers every address with its own page, and a 200 at that.
		expect(check({ ...stella, body: '<html>Sign in to Wi-Fi</html>' })).toBe('offline');
	});

	it('says a sign-in is needed when a login proxy redirects or refuses the check', () => {
		expect(check(heldRedirect)).toBe('signIn');
		expect(check(foreignRefusal)).toBe('signIn');
	});

	it('does not send anyone to a proxy for Stella’s own refusal', () => {
		expect(check(ownRefusal)).toBe('offline');
	});
});

describe('whether an answer is a login proxy asking for a sign-in', () => {
	it('is so for a foreign 401 and for a redirect that was followed', () => {
		expect(loginAsked(foreignRefusal)).toBe(true);
		expect(loginAsked({ ...stella, redirected: true })).toBe(true);
	});

	it('is so for a picture whose request ended on another host', () => {
		expect(loginAsked({ ...stella, status: 0, type: 'opaque' })).toBe(true);
	});

	it('is not so for Stella’s answers, its own refusal and its errors included', () => {
		expect(loginAsked(stella)).toBe(false);
		expect(loginAsked(ownRefusal)).toBe(false);
		for (const status of [304, 403, 404, 500, 503]) {
			expect(loginAsked({ ...stella, status })).toBe(false);
		}
	});

	it('leaves a redirect not followed open: a page load gets one from Stella too', () => {
		expect(loginAsked(heldRedirect)).toBe(false);
	});
});

describe('what the answer to a page’s request proves', () => {
	it('is Stella in reach for her own answers, whatever was believed before', () => {
		for (const before of ['reachable', 'signIn', 'offline'] as const) {
			expect(standingFromAnswer(stella, before)).toBe('reachable');
			expect(standingFromAnswer(ownRefusal, before)).toBe('reachable');
		}
	});

	it('is a sign-in needed for a login proxy’s refusal', () => {
		expect(standingFromAnswer(foreignRefusal, 'reachable')).toBe('signIn');
		expect(standingFromAnswer(foreignRefusal, 'offline')).toBe('signIn');
	});

	it('is open for a redirected page load, so Stella is asked while she was out of reach', () => {
		expect(standingFromAnswer(heldRedirect, 'signIn')).toBe('check');
		expect(standingFromAnswer(heldRedirect, 'offline')).toBe('check');
	});

	it('changes nothing for a redirected page load while Stella is in reach', () => {
		expect(standingFromAnswer(heldRedirect, 'reachable')).toBeNull();
	});
});

// A redirect to another host and a dead network fail the same way, so the request is asked again without following.
describe('what a failed request turns out to be when asked again', () => {
	it('is a login proxy when the answer is a redirect or a foreign 401', () => {
		expect(standingFromRetry(heldRedirect)).toBe('signIn');
		expect(standingFromRetry(foreignRefusal)).toBe('signIn');
	});

	it('is a lost network when it fails again', () => {
		expect(standingFromRetry(null)).toBe('offline');
	});

	it('is Stella in reach when it is answered after all', () => {
		expect(standingFromRetry(stella)).toBe('reachable');
		expect(standingFromRetry(ownRefusal)).toBe('reachable');
	});
});

// The page hears `offline`/`online` before the worker's `navigator.onLine` catches up; trusting the worker kept From Immich enabled offline.
describe('a reachability check', () => {
	it('carries what the page saw of the device', () => {
		expect(readCheck(checkMessage(false))).toEqual({ deviceOnline: false });
		expect(readCheck(checkMessage(true))).toEqual({ deviceOnline: true });
	});

	it('from a page older than that still counts, leaving the device to the worker', () => {
		// During an update the new worker can still hear a page of the previous build for a moment.
		expect(readCheck(CHECK_REACHABILITY)).toEqual({ deviceOnline: null });
	});

	it('is not confused with another message on the same channel', () => {
		expect(readCheck({ type: CHECK_REACHABILITY, deviceOnline: 'no' })).toBeNull();
		expect(readCheck({ type: REPORT_REACHABILITY, reachable: true })).toBeNull();
		expect(readCheck('stella:reachability?')).toBeNull();
		expect(readCheck(null)).toBeNull();
	});
});
