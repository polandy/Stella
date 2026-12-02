import { describe, expect, it } from 'bun:test';
import { ANSWER_ANCHOR_PATTERN, answerAnchor, answerKey, withAnchor } from './answer-key';

// One key per claim, never per rule (ADR-117), so a claim reached from both ends cannot be answered twice and undone by half.

describe('answerKey', () => {
	it('gives one key to a claim reached from either end', () => {
		expect(answerKey('sibling', 'lisa', 'hans')).toBe(answerKey('sibling', 'hans', 'lisa'));
	});

	it('keeps two relations over the same pair apart', () => {
		expect(answerKey('parent', 'lisa', 'hans')).not.toBe(answerKey('sibling', 'lisa', 'hans'));
	});

	/* Namespaced, so a suggestion and a stored relationship sharing an id never collide. */
	it('is a removal key, so the toast region can hold it like any other', () => {
		expect(answerKey('parent', 'a', 'b')).toStartWith('suggestion:');
	});
});

describe('answerAnchor', () => {
	// With JavaScript off the redirect carries this, landing beside the row.
	it('names the claim from either end', () => {
		expect(answerAnchor('parent', '01J', '01K')).toBe(answerAnchor('parent', '01K', '01J'));
	});

	/* A fragment may not carry the space `pairKey` joins with, or the anchor silently misses. */
	it('carries only what a fragment may', () => {
		expect(answerAnchor('sibling', '01J', '01K')).toMatch(ANSWER_ANCHOR_PATTERN);
		expect(answerAnchor('sibling', '01J', '01K')).not.toInclude(' ');
	});

	// The redirect checks this pattern, and the hidden input is whatever the browser sends.
	it('rejects anything that is not one', () => {
		for (const hostile of ['claim-a/../..', 'claim-a#x', '../evil', 'claim a', '']) {
			expect(ANSWER_ANCHOR_PATTERN.test(hostile)).toBe(false);
		}
	});
});

describe('withAnchor', () => {
	// The only client-written part of the redirect, so it appends nothing it did not produce.
	it('lands the reload beside the row it answered', () => {
		expect(withAnchor('/settings/relationships?review', 'claim-parent-01J-01K')).toBe(
			'/settings/relationships?review#claim-parent-01J-01K'
		);
	});

	it('returns to the place alone when nothing was carried', () => {
		expect(withAnchor('/settings/relationships', null)).toBe('/settings/relationships');
	});

	it('appends nothing it did not produce itself', () => {
		for (const hostile of ['../evil', 'claim-a/../..', 'claim a', '']) {
			expect(withAnchor('/settings/relationships', hostile)).toBe('/settings/relationships');
		}
	});
});
