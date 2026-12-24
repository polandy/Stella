import { describe, expect, test } from 'bun:test';
import { countCasts, readBaseline } from '../eslint-rules/cast-baseline';
import { compareToBaseline } from './lib/types-ratchet';

// `eslint-rules/cast-baseline.json` lists the type assertions that predate the rules; it only shrinks (docs/dev/lint-rules.md#type-assertions).

/** Only ever lowered: a removed cast is removed from the baseline and this drops with it. */
const BOUND = { double: 124, plain: 267 };

const baseline = readBaseline();
const total = (counts: Record<string, number>) => Object.values(counts).reduce((a, n) => a + n, 0);

describe('type-assertion baseline', () => {
	test('holds no more than the fixed bound, and says so itself', () => {
		expect(total(baseline.double)).toBeLessThanOrEqual(BOUND.double);
		expect(total(baseline.plain)).toBeLessThanOrEqual(BOUND.plain);
		expect(baseline.bound).toEqual({
			double: total(baseline.double),
			plain: total(baseline.plain)
		});
	});

	test('no file has more flagged casts than recorded, none has fewer', async () => {
		const found = await countCasts();
		for (const kind of ['double', 'plain'] as const) {
			const { regressions, stale } = compareToBaseline(baseline[kind], found[kind]);
			expect({ kind, regressions }).toEqual({ kind, regressions: [] });
			expect({ kind, stale }).toEqual({ kind, stale: [] });
		}
	}, 120_000);
});
