import { describe, expect, it } from 'bun:test';
import { NO_RECORDS, countsValue, readCounts, totalOf } from './record-counts';

describe('the counts of a person', () => {
	it('add up over every kind', () => {
		expect(totalOf({ ...NO_RECORDS, note: 2, plan: 10, tag: 1 })).toBe(13);
		expect(totalOf(NO_RECORDS)).toBe(0);
	});

	it('are one text whatever order they come in, and read back from it', () => {
		const { note, ...rest } = { ...NO_RECORDS, note: 3 };
		const value = countsValue({ ...rest, note });
		expect(value).toBe(countsValue({ ...NO_RECORDS, note: 3 }));
		expect(readCounts(value)).toEqual({ ...NO_RECORDS, note: 3 });
	});

	it('are none for what is no counts', () => {
		for (const value of [null, 'archived', '3', '{"note":-1}'])
			expect([value, readCounts(value)]).toEqual([value, null]);
	});
});
