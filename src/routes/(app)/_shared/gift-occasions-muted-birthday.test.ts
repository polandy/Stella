import { describe, expect, test } from 'bun:test';
import { nextOccasionFor } from '#lib/gifts/idea-list.js';
import type { UpcomingSource } from '#lib/server/domain/dates/upcoming.js';
import { birthdaysAhead } from './gift-occasions';

const TODAY = '2026-10-30';

function birthday(over: Partial<UpcomingSource> = {}): UpcomingSource {
	return {
		dateId: null,
		contactId: 'mia',
		contactName: 'Mia Brunner',
		avatarPhotoId: null,
		isDeceased: false,
		kind: 'birthday',
		label: null,
		date: '2019-11-12',
		recursYearly: true,
		remind: true,
		...over
	};
}

/** The profile's birthday with its switch off (ADR-152): still a gift occasion. */
const muted = (over: Partial<UpcomingSource> = {}) => birthday({ remind: false, ...over });

const occasionOf = (sources: UpcomingSource[]) =>
	nextOccasionFor('mia', birthdaysAhead(sources, TODAY), TODAY);

describe('birthdaysAhead', () => {
	test('a muted birthday is still the gift occasion', () => {
		expect(occasionOf([birthday(), muted()])).toEqual({
			kind: 'birthday',
			date: '2026-11-12',
			daysUntil: 13
		});
	});

	test('an Other birthday kept beside the profile is no occasion; the profile’s is', () => {
		const other = birthday({
			dateId: 'd1',
			kind: 'custom',
			label: 'Other birthday',
			date: '2019-11-01',
			remind: false
		});
		expect(occasionOf([birthday(), other]).date).toBe('2026-11-12');
		expect(birthdaysAhead([other], TODAY)).toEqual([]);
	});

	test('a muted birthday after Christmas Eve leaves Christmas first', () => {
		expect(occasionOf([muted({ date: '2019-03-01' })]).kind).toBe('christmas');
	});

	test("a deceased person's muted birthday is no occasion", () => {
		expect(birthdaysAhead([muted({ isDeceased: true })], TODAY)).toEqual([]);
	});

	test('a muted date that is not a birthday stays out', () => {
		expect(birthdaysAhead([muted({ kind: 'anniversary' })], TODAY)).toEqual([]);
	});

	test('is empty without dates', () => {
		expect(birthdaysAhead([], TODAY)).toEqual([]);
	});
});
