import { describe, expect, it } from 'bun:test';
import {
	placeOf,
	returnedTo,
	reviewHref,
	reviewIsOpen,
	reviewLocationFrom,
	reviewQuery
} from './review-url';

// Dropping `review` closes the pass, and keeping `/action` redirects off the review.

describe('reviewHref', () => {
	it('keeps the pass open with no other place to be', () => {
		expect(reviewHref()).toBe('/settings/relationships?review');
	});

	it('carries the search and the cursor', () => {
		expect(reviewHref({ query: 'Ammann', after: 'Nadja Ammann|01J' })).toBe(
			'/settings/relationships?review&q=Ammann&after=Nadja+Ammann%7C01J'
		);
	});

	/* One cursor at a time: a page is either walking forward or walking back, never both. */
	it('prefers the forward cursor when handed both', () => {
		expect(reviewHref({ after: 'a', before: 'b' })).toBe('/settings/relationships?review&after=a');
	});

	it('addresses the declined log', () => {
		expect(reviewHref({ declined: true })).toBe('/settings/relationships?review&declined');
	});
});

describe('reviewLocationFrom', () => {
	it('reads a place back out of a URL', () => {
		const at = reviewLocationFrom(
			new URL(`http://x${reviewHref({ query: 'Roth', after: 'k' })}`).searchParams
		);
		expect(at).toEqual({ query: 'Roth', after: 'k', before: null, declined: false });
	});

	// Keeps `?/dismissSuggestion` out of the redirect.
	it('drops the form action a POST arrives with', () => {
		const posted = new URL('http://x/settings/relationships?review&after=k&/dismissSuggestion');
		expect(reviewHref(reviewLocationFrom(posted.searchParams))).toBe(
			'/settings/relationships?review&after=k'
		);
	});

	it('knows whether the pass was asked for at all', () => {
		expect(reviewIsOpen(new URL('http://x/settings/relationships').searchParams)).toBe(false);
		expect(reviewIsOpen(new URL('http://x/settings/relationships?review').searchParams)).toBe(true);
	});
});

describe('the place an answer returns to', () => {
	// The search and cursor travel in the body, as a form action drops the query string.
	it('carries a page and a search through a form and back', () => {
		const at = { query: 'Ammann', after: 'Nadja Ammann|01J' };
		expect(returnedTo(reviewQuery(at))).toBe(reviewHref(at));
	});

	/* A form that carried nothing still lands on the review rather than on nothing. */
	it('falls back to the top of the list', () => {
		expect(returnedTo(null)).toBe('/settings/relationships?review');
		expect(returnedTo('')).toBe('/settings/relationships?review');
	});

	// A tampered hidden field can move the reader only inside the review.
	it('cannot be steered off this screen', () => {
		expect(returnedTo('q=x&after=y&evil=https://elsewhere.example')).toBe(
			'/settings/relationships?review&q=x&after=y'
		);
		expect(returnedTo('https://elsewhere.example')).toBe('/settings/relationships?review');
	});
});

describe('placeOf', () => {
	// The log never filters, so a `q` there would describe a filter nothing applies.
	it('drops a search the declined log does not apply', () => {
		expect(reviewHref(placeOf({ declined: true, query: 'Gerber' }))).toBe(
			'/settings/relationships?review&declined'
		);
		expect(placeOf({ declined: true, query: 'Gerber', after: 'k' }).query).toBeUndefined();
		expect(placeOf({ declined: true, after: 'k' }).after).toBe('k');
	});

	/* The list does use it, so there the place comes through untouched. */
	it("leaves the list's own place alone", () => {
		const at = { query: 'Gerber', after: 'k', before: null, declined: false };
		expect(placeOf(at)).toBe(at);
	});
});
