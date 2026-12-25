import { describe, expect, it } from 'bun:test';
import { tieReading, type LifeFacts } from './widowed';

// The five rules of docs/dev/concepts/person-death.md §2, one by one.

const alive: LifeFacts = { isDeceased: false, deathDate: null };
const died = (deathDate: string | null): LifeFacts => ({ isDeceased: true, deathDate });
const tie = (typeKey: string, status: string, untilDate: string | null = null) => ({
	typeKey,
	status,
	untilDate
});

describe('tieReading', () => {
	it('rule 1: leaves every other type as stored, whoever has died', () => {
		for (const key of ['parent_child', 'sibling', 'friend', 'cares_for', 'own_type']) {
			expect(tieReading(tie(key, 'current'), alive, died('2021-03-03'))).toEqual({
				reading: 'current',
				endDay: null
			});
			expect(tieReading(tie(key, 'former', '2021-03-03'), died('2021-03-03'), alive)).toEqual({
				reading: 'former',
				endDay: null
			});
		}
	});

	it('rule 2: a divorce stays former, with nobody dead and with a later death', () => {
		const former = { reading: 'former', endDay: null } as const;
		expect(tieReading(tie('spouse', 'former', '2010-01-01'), alive, alive)).toEqual(former);
		expect(tieReading(tie('spouse', 'former', '2010-01-01'), alive, died('2021-03-03'))).toEqual(
			former
		);
		expect(tieReading(tie('spouse', 'former'), alive, died('2021-03-03'))).toEqual(former);
	});

	it('rule 2: a former tie without an end day is not matched to a death without a day', () => {
		expect(tieReading(tie('spouse', 'former'), alive, died(null)).reading).toBe('former');
	});

	it('rule 3: a former tie that ended on the death day of either end is widowed', () => {
		const widowed = { reading: 'widowed', endDay: '2021-03-03' } as const;
		const stored = tie('partner', 'former', '2021-03-03');
		expect(tieReading(stored, alive, died('2021-03-03'))).toEqual(widowed);
		expect(tieReading(stored, died('2021-03-03'), alive)).toEqual(widowed);
		// Matched on the later death, it still ends on the earlier one.
		expect(tieReading(stored, died('2021-03-03'), died('2019-05-05'))).toEqual({
			reading: 'widowed',
			endDay: '2019-05-05'
		});
	});

	it('rule 3: matches the same stored value only, and only the day of a recorded death', () => {
		expect(
			tieReading(tie('spouse', 'former', '2021-03-03'), alive, died('2021-03-04')).reading
		).toBe('former');
		expect(tieReading(tie('spouse', 'former', '2021-03-03'), alive, died('2021')).reading).toBe(
			'former'
		);
		expect(
			tieReading(tie('spouse', 'former', '2021-03-03'), alive, {
				isDeceased: false,
				deathDate: '2021-03-03'
			}).reading
		).toBe('former');
	});

	it('rule 4: a current tie between two living people is current', () => {
		expect(tieReading(tie('spouse', 'current'), alive, alive)).toEqual({
			reading: 'current',
			endDay: null
		});
	});

	it('rule 5: a current partner or spouse tie with a dead end is widowed, from either end', () => {
		for (const key of ['partner', 'spouse']) {
			const widowed = { reading: 'widowed', endDay: '2021-03-03' } as const;
			expect(tieReading(tie(key, 'current'), alive, died('2021-03-03'))).toEqual(widowed);
			expect(tieReading(tie(key, 'current'), died('2021-03-03'), alive)).toEqual(widowed);
		}
	});

	it('rule 5: both dead ends it on the earlier known day, an unknown day leaves it open', () => {
		const current = tie('spouse', 'current');
		expect(tieReading(current, died('2021-03-03'), died('2018-01-02')).endDay).toBe('2018-01-02');
		expect(tieReading(current, died(null), died('2021-03-03')).endDay).toBe('2021-03-03');
		expect(tieReading(current, died(null), alive)).toEqual({ reading: 'widowed', endDay: null });
		expect(tieReading(current, died(null), died(null))).toEqual({
			reading: 'widowed',
			endDay: null
		});
	});

	it('rule 5: the death ends it, not an until day still on the row', () => {
		expect(tieReading(tie('spouse', 'current', '2030-01-01'), alive, died('2021-03-03'))).toEqual({
			reading: 'widowed',
			endDay: '2021-03-03'
		});
	});
});
