import { describe, expect, it } from 'bun:test';
import { contactRepositoryWith, fixedClock } from '../testing';
import {
	asSetBirthday,
	birthdayAfter,
	InvalidBirthdayError,
	setBirthday,
	storedBirthdayOf,
	type StoredBirthday
} from './birthday';
import { InvalidBirthEstimateError } from './birth-year';
import type { Contact } from './contacts';
import { ContactGoneError } from './require-visible';

const NOW = Date.UTC(2026, 11, 28, 9);
const viewer = { id: 'u1', householdId: 'h1' };

const none: StoredBirthday = {
	birthDate: null,
	birthDatePrecision: 'full',
	birthYearEstimate: null,
	birthdayMuted: false
};
const born = (over: Partial<StoredBirthday>): StoredBirthday => ({ ...none, ...over });

describe('birthdayAfter', () => {
	it('sets a whole day, dropping an estimate the year now answers', () => {
		expect(
			birthdayAfter(born({ birthYearEstimate: '1990' }), { contactId: 'c', date: '1991-04-02' })
		).toEqual(born({ birthDate: '1991-04-02' }));
	});

	it('sets a day without a year beside the estimate already there', () => {
		expect(
			birthdayAfter(born({ birthYearEstimate: '1990' }), { contactId: 'c', date: '--04-02' })
		).toEqual(
			born({ birthDate: '--04-02', birthDatePrecision: 'month_day', birthYearEstimate: '1990' })
		);
	});

	it('changes the day and keeps the switch as it was', () => {
		const muted = born({ birthDate: '1991-04-02', birthdayMuted: true });
		expect(birthdayAfter(muted, { contactId: 'c', date: '1991-04-03' })).toEqual(
			born({ birthDate: '1991-04-03', birthdayMuted: true })
		);
	});

	it('turns a year alone into a day, unmuted, unless asked otherwise', () => {
		const year = born({ birthDate: '1991', birthDatePrecision: 'year' });
		expect(birthdayAfter(year, { contactId: 'c', date: '1991-04-02' })).toEqual(
			born({ birthDate: '1991-04-02' })
		);
		expect(birthdayAfter(year, { contactId: 'c', date: '1991-04-02', muted: true })).toEqual(
			born({ birthDate: '1991-04-02', birthdayMuted: true })
		);
	});

	it('mutes and unmutes a birthday that names a day, changing nothing else', () => {
		const day = born({
			birthDate: '--04-02',
			birthDatePrecision: 'month_day',
			birthYearEstimate: '1990'
		});
		const muted = birthdayAfter(day, { contactId: 'c', muted: true });
		expect(muted).toEqual({ ...day, birthdayMuted: true });
		expect(birthdayAfter(muted, { contactId: 'c', muted: false })).toEqual(day);
	});

	it('refuses the switch where no day is on record', () => {
		for (const now of [
			none,
			born({ birthDate: '1991', birthDatePrecision: 'year' }),
			born({ birthYearEstimate: '1990' })
		]) {
			expect(() => birthdayAfter(now, { contactId: 'c', muted: true })).toThrow(
				'This person has no birthday day to mute.'
			);
		}
	});

	it('removes day, estimate and switch together', () => {
		const all = born({
			birthDate: '--04-02',
			birthDatePrecision: 'month_day',
			birthYearEstimate: '1990',
			birthdayMuted: true
		});
		expect(birthdayAfter(all, { contactId: 'c', date: null })).toEqual(none);
	});

	it('refuses a malformed day and one not in the calendar', () => {
		expect(() => birthdayAfter(none, { contactId: 'c', date: '2.4.1991' })).toThrow(
			InvalidBirthdayError
		);
		expect(() => birthdayAfter(none, { contactId: 'c', date: '1991-02-29' })).toThrow(
			InvalidBirthdayError
		);
		// 29 February without a year is a day that comes round.
		expect(birthdayAfter(none, { contactId: 'c', date: '--02-29' }).birthDate).toBe('--02-29');
	});

	it('changes nothing for a command that asks nothing', () => {
		const day = born({ birthDate: '1991-04-02' });
		expect(birthdayAfter(day, { contactId: 'c' })).toBe(day);
	});
});

describe('birthdayAfter with an estimate', () => {
	it('sets a day without a year with the estimate given, replacing the old one', () => {
		expect(
			birthdayAfter(born({ birthYearEstimate: '1990' }), {
				contactId: 'c',
				date: '--03-14',
				estimate: '1992'
			})
		).toEqual(
			born({ birthDate: '--03-14', birthDatePrecision: 'month_day', birthYearEstimate: '1992' })
		);
	});

	it('takes the estimate off when it is given as null beside a day without a year', () => {
		expect(
			birthdayAfter(born({ birthYearEstimate: '1990' }), {
				contactId: 'c',
				date: '--03-14',
				estimate: null
			})
		).toEqual(born({ birthDate: '--03-14', birthDatePrecision: 'month_day' }));
	});

	it('ignores an estimate beside a whole day, which the year already answers', () => {
		expect(birthdayAfter(none, { contactId: 'c', date: '1992-03-14', estimate: '1980' })).toEqual(
			born({ birthDate: '1992-03-14' })
		);
	});

	it('keeps an estimate alone, with no day, when removing the day', () => {
		expect(
			birthdayAfter(born({ birthDate: '--03-14', birthDatePrecision: 'month_day' }), {
				contactId: 'c',
				date: null,
				estimate: '1992'
			})
		).toEqual(born({ birthYearEstimate: '1992' }));
	});

	it('refuses an estimate out of range when it is written', async () => {
		const deps = {
			contacts: contactRepositoryWith({
				findByIdVisibleTo: async () =>
					({
						id: 'lea',
						birthDate: null,
						birthDatePrecision: 'full',
						birthYearEstimate: null,
						birthdayMuted: false
					}) as Contact
			}),
			birthdays: { writeBirthday: async () => true },
			clock: fixedClock(NOW)
		};
		await expect(
			setBirthday(deps, viewer, { contactId: 'lea', date: '--03-14', estimate: '1500' })
		).rejects.toBeInstanceOf(InvalidBirthEstimateError);
	});
});

describe('storedBirthdayOf', () => {
	it('reads an estimate alone, which a contact shows as precision age, as no date', () => {
		expect(
			storedBirthdayOf({
				birthDate: '1990',
				birthDatePrecision: 'age',
				birthYearEstimate: '1990',
				birthdayMuted: false
			})
		).toEqual(born({ birthYearEstimate: '1990' }));
	});
});

describe('setBirthday', () => {
	function lea(contact: Partial<Contact> | null, sees = true) {
		const written: { birthday: StoredBirthday; at: number }[] = [];
		const deps = {
			contacts: contactRepositoryWith({
				findByIdVisibleTo: async (_viewer, id) =>
					contact && id === 'lea'
						? ({
								id,
								birthDate: null,
								birthDatePrecision: 'full',
								birthYearEstimate: null,
								birthdayMuted: false,
								...contact
							} as Contact)
						: null
			}),
			birthdays: {
				writeBirthday: async (
					_viewer: unknown,
					_id: string,
					birthday: StoredBirthday,
					at: number
				) => {
					if (sees) written.push({ birthday, at });
					return sees;
				}
			},
			clock: fixedClock(NOW)
		};
		return { deps, written };
	}

	it('writes the birthday the profile holds afterwards, at the clock', async () => {
		const { deps, written } = lea({});
		expect(
			await setBirthday(deps, viewer, { contactId: 'lea', date: '--04-02', muted: true })
		).toEqual({
			contactId: 'lea'
		});
		expect(written).toEqual([
			{
				birthday: born({
					birthDate: '--04-02',
					birthDatePrecision: 'month_day',
					birthdayMuted: true
				}),
				at: NOW
			}
		]);
	});

	it('refuses a person the viewer does not see, writing nothing', async () => {
		const { deps, written } = lea(null);
		await expect(
			setBirthday(deps, viewer, { contactId: 'lea', date: '1991-04-02' })
		).rejects.toBeInstanceOf(ContactGoneError);
		expect(written).toEqual([]);
	});

	it('refuses when the write finds the person gone', async () => {
		const { deps } = lea({}, false);
		await expect(
			setBirthday(deps, viewer, { contactId: 'lea', date: '1991-04-02' })
		).rejects.toBeInstanceOf(ContactGoneError);
	});
});

describe('asSetBirthday', () => {
	const add = (
		over: Partial<Parameters<typeof asSetBirthday>[0]>
	): Parameters<typeof asSetBirthday>[0] => ({
		contactId: 'lea',
		kind: 'birthday',
		label: null,
		date: '1991-04-02',
		recursYearly: true,
		remind: true,
		...over
	});

	it('turns a birthday sent as a date into the birthday command', () => {
		expect(asSetBirthday(add({}))).toEqual({ contactId: 'lea', date: '1991-04-02' });
	});

	it('mutes it when it was sent muted or as a one-time date', () => {
		expect(asSetBirthday(add({ remind: false }))).toEqual({
			contactId: 'lea',
			date: '1991-04-02',
			muted: true
		});
		expect(asSetBirthday(add({ recursYearly: false }))).toEqual({
			contactId: 'lea',
			date: '1991-04-02',
			muted: true
		});
	});

	it('leaves every other kind to the dates', () => {
		expect(asSetBirthday(add({ kind: 'anniversary' }))).toBeNull();
		expect(asSetBirthday(add({ kind: 'custom', label: 'Name day' }))).toBeNull();
	});
});
