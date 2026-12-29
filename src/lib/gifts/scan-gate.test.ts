import { describe, expect, it } from 'bun:test';
import { heldFrom, nextScan, OPEN_GATE, type ScanGate } from './scan-gate';

const A = '4002051741938';
const B = '4005556264469';

/** Feeds [read, now] pairs through the gate and returns what each one took. */
function feed(reads: ReadonlyArray<readonly [string | null, number]>, from: ScanGate = OPEN_GATE) {
	let gate = from;
	return reads.map(([read, now]) => {
		const next = nextScan(gate, read, now);
		gate = next.gate;
		return next.taken;
	});
}

describe('nextScan', () => {
	it('takes a code read twice in a row', () => {
		expect(
			feed([
				[A, 0],
				[A, 100]
			])
		).toEqual([null, A]);
	});

	it('does not count a single odd frame', () => {
		expect(
			feed([
				[A, 0],
				[B, 100],
				[B, 200]
			])
		).toEqual([null, null, B]);
	});

	it('starts again after a frame with no code', () => {
		expect(
			feed([
				[A, 0],
				[null, 100],
				[A, 200],
				[A, 300]
			])
		).toEqual([null, null, null, A]);
	});

	it('ignores the taken code for three seconds', () => {
		expect(
			feed([
				[A, 0],
				[A, 1000],
				[A, 1500],
				[A, 2000],
				[A, 3999]
			])
		).toEqual([null, A, null, null, null]);
	});

	it('takes it again once the hold is over', () => {
		expect(
			feed([
				[A, 0],
				[A, 1000],
				[A, 4000],
				[A, 4100]
			])
		).toEqual([null, A, null, A]);
	});

	it('lets another code through during the hold', () => {
		expect(
			feed([
				[A, 0],
				[A, 1000],
				[B, 1100],
				[B, 1200]
			])
		).toEqual([null, A, null, B]);
	});

	it('forgets the candidate at a held read', () => {
		expect(
			feed([
				[A, 0],
				[A, 100],
				[B, 200],
				[A, 300],
				[B, 400]
			])
		).toEqual([null, A, null, null, null]);
	});

	it('keeps holding the taken code while another one is a candidate', () => {
		expect(
			feed([
				[A, 0],
				[A, 100],
				[B, 200],
				[A, 300],
				[A, 400]
			])
		).toEqual([null, A, null, null, null]);
	});

	it('returns a new gate', () => {
		const before = { ...OPEN_GATE };
		const { gate } = nextScan(OPEN_GATE, A, 0);
		expect(gate).not.toBe(OPEN_GATE);
		expect(OPEN_GATE).toEqual(before);
	});
});

describe('heldFrom', () => {
	it('holds a code from the moment its card closed', () => {
		const reads = [
			[A, 5100],
			[A, 5200],
			[A, 7999],
			[A, 8000],
			[A, 8100]
		] as const;
		expect(feed(reads, heldFrom(A, 5000))).toEqual([null, null, null, null, A]);
	});

	it('is a gate that has just taken the code', () => {
		expect(heldFrom(A, 5000)).toEqual({ candidate: null, reads: 0, taken: A, takenAt: 5000 });
	});
});
