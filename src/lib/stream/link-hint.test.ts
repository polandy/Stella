import { describe, expect, it } from 'bun:test';
import { LINK_PARAM, linkHintHref } from './link-hint';

describe('linkHintHref', () => {
	it('carries the first two people of a moment to the stream', () => {
		expect(linkHintHref(['julia', 'marco'])).toBe(`/?${LINK_PARAM}=julia,marco`);
	});

	it('is the plain stream when there is nobody to link', () => {
		expect(linkHintHref(null)).toBe('/');
	});
});
