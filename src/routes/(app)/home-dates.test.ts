import { describe, expect, it } from 'bun:test';
import { datesForHome } from './home-dates';

// Home's dates, uncapped for *This week* (docs/dev/design/screens/home.md).

describe('datesForHome', () => {
	const birthday = (n: number) => ({
		dateId: null,
		contactId: `c${n}`,
		contactName: `Person ${n}`,
		avatarPhotoId: null,
		isDeceased: false,
		kind: 'birthday' as const,
		label: null,
		date: `1990-06-${15 + n}`,
		recursYearly: true,
		remind: true
	});

	it('hands This week every date ahead, and Coming up its first five', () => {
		const sources = [1, 2, 3, 4, 5, 6, 7].map(birthday);
		const { every, comingUp } = datesForHome(sources, '2050-06-15');
		expect(every.map((date) => date.contactId)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7']);
		expect(comingUp).toEqual(every.slice(0, 5));
	});

	it('leaves out an Other birthday kept beside the profile, and a muted birthday (ADR-152)', () => {
		const other = {
			...birthday(1),
			dateId: 'd-other',
			kind: 'custom' as const,
			label: 'Other birthday',
			date: '1990-06-17',
			remind: false
		};
		const muted = { ...birthday(3), remind: false };
		const { every } = datesForHome([birthday(1), other, birthday(2), muted], '2050-06-15');
		expect(every.map((date) => [date.contactId, date.kind])).toEqual([
			['c1', 'birthday'],
			['c2', 'birthday']
		]);
	});

	it('hands out nothing where there is no date', () => {
		expect(datesForHome([], '2050-06-15')).toEqual({ every: [], comingUp: [] });
	});
});
