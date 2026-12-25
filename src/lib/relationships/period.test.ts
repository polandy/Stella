import { describe, expect, it } from 'bun:test';
import { tieSpan, yearSpan } from './period';

describe('yearSpan', () => {
	it('names the years a link ran', () => {
		expect(yearSpan('2015-03-01', '2018-06-30')).toBe('2015–2018');
	});

	it('names one year when the link began and ended in it', () => {
		expect(yearSpan('2018-01-01', '2018-06-30')).toBe('2018');
	});

	it('says nothing for a span with only one end', () => {
		expect(yearSpan('2015-03-01', null)).toBeNull();
		expect(yearSpan(null, '2018-06-30')).toBeNull();
		expect(yearSpan(null, null)).toBeNull();
	});
});

describe('tieSpan', () => {
	const span = (over: Partial<Parameters<typeof tieSpan>[0]>) =>
		tieSpan({ sinceDate: null, untilDate: null, reading: 'current', endDay: null, ...over });

	it('gives the years of a tie with both ends, else the one end it has', () => {
		expect(span({ sinceDate: '2015-03-01', untilDate: '2018-06-30', reading: 'former' })).toEqual({
			kind: 'years',
			text: '2015–2018'
		});
		expect(span({ sinceDate: '2015-03-01' })).toEqual({ kind: 'since', day: '2015-03-01' });
		expect(span({ untilDate: '2018-06-30' })).toEqual({ kind: 'until', day: '2018-06-30' });
		expect(span({})).toBeNull();
	});

	const widowed = { reading: 'widowed', sinceDate: '1988-06-12' } as const;

	it('ends a widowed tie on the death, not on its own until day', () => {
		expect(span({ ...widowed, untilDate: '2030-01-01', endDay: '2021-03-03' })).toEqual({
			kind: 'years',
			text: '1988–2021'
		});
		expect(span({ ...widowed, endDay: '1988-12-01' })).toEqual({ kind: 'years', text: '1988' });
	});

	it('ends in a dagger while the day of death is not known', () => {
		expect(span({ ...widowed, untilDate: '2030-01-01' })).toEqual({
			kind: 'years',
			text: '1988–†'
		});
	});

	it('says until when with no since day, and nothing when neither end is known', () => {
		expect(span({ reading: 'widowed', endDay: '2021-03-03' })).toEqual({
			kind: 'until',
			day: '2021-03-03'
		});
		expect(span({ reading: 'widowed' })).toBeNull();
	});

	it('shows no span when the death lies before the since day', () => {
		expect(span({ ...widowed, endDay: '1988-06-11' })).toBeNull();
		expect(span({ ...widowed, endDay: '1980-01-01' })).toBeNull();
		expect(span({ ...widowed, endDay: '1988-06-12' })).toEqual({ kind: 'years', text: '1988' });
	});
});
