import { describe, expect, it } from 'bun:test';
import type { UpcomingSource } from '#lib/server/domain/dates/upcoming.js';
import { giftBirthdayOf } from './gift-occasions';

// The birthday the Gifts card files a gift with no time under (docs/dev/02 §2.25.13).

const birthday = (contactId: string, date: string, remind = true): UpcomingSource => ({
	dateId: null,
	contactId,
	contactName: contactId,
	avatarPhotoId: null,
	isDeceased: false,
	kind: 'birthday',
	label: null,
	date,
	recursYearly: true,
	remind,
	derived: false
});

describe('giftBirthdayOf', () => {
	it('is that person’s next one', () => {
		const sources = [birthday('other', '1990-11-01'), birthday('anna', '1990-03-04')];
		expect(giftBirthdayOf(sources, 'anna', '2026-12-23')).toBe('2027-03-04');
	});

	it('counts a muted one, as on `/gifts`', () => {
		expect(giftBirthdayOf([birthday('anna', '1990-03-04', false)], 'anna', '2026-12-23')).toBe(
			'2027-03-04'
		);
	});

	it('is none without a birthday', () => {
		expect(giftBirthdayOf([], 'anna', '2026-12-23')).toBeNull();
	});
});
