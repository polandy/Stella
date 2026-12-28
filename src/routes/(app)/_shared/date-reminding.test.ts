import { describe, expect, it } from 'bun:test';
import type { Contact } from '#lib/server/domain/contacts/contacts.js';
import type { StoredBirthday } from '#lib/server/domain/contacts/birthday.js';
import type { ImportantDate } from '#lib/server/domain/dates/important-dates.js';
import { answerOf, formOf, routeEvent } from '#lib/server/testing/index.js';
import type { RequestEvent } from '@sveltejs/kit';
import { dateRemindingActions } from './date-reminding';

// Mute and unmute from Home and from the person's page (docs/dev/02 §2.13.2): the form names the person, and no date row for the birthday, whose switch is on the person (ADR-152).

const actions = dateRemindingActions((id) => `/back/${id}`);

function world(contact: Partial<Contact> | null, rows: ImportantDate[] = []) {
	const birthdays: StoredBirthday[] = [];
	const reminded: { dateId: string; remind: boolean }[] = [];
	const contacts = {
		findByIdVisibleTo: async () =>
			contact
				? ({
						id: 'c1',
						birthDate: null,
						birthDatePrecision: 'full',
						birthYearEstimate: null,
						birthdayMuted: false,
						...contact
					} as Contact)
				: null
	};
	const services = {
		records: {
			birthdayDeps: {
				contacts,
				birthdays: {
					writeBirthday: async (_viewer: unknown, _id: string, birthday: StoredBirthday) => {
						birthdays.push(birthday);
						return 'written' as const;
					}
				},
				clock: { now: () => 5 }
			},
			importantDateDeps: {
				contacts,
				dates: {
					listForContactVisibleTo: async () => rows,
					setRemind: async (_c: string, dateId: string, remind: boolean) => {
						reminded.push({ dateId, remind });
						return true;
					}
				},
				ids: { next: () => 'new-row' },
				clock: { now: () => 5 }
			}
		}
	} as never;
	return { services, birthdays, reminded };
}

const post = (services: never, run: 'muteDate' | 'unmuteDate', fields: Record<string, string>) =>
	answerOf(actions[run](routeEvent<RequestEvent>({ services, form: formOf(fields) })));

describe('muteDate and unmuteDate', () => {
	it('mutes a dated entry by its row and goes back to where it came from', async () => {
		const w = world({});
		const answer = await post(w.services, 'muteDate', { contactId: 'c1', dateId: 'row-1' });
		expect(answer).toEqual({ kind: 'redirect', status: 303, location: '/back/c1' });
		expect(w.reminded).toEqual([{ dateId: 'row-1', remind: false }]);
	});

	it('mutes the birthday by the switch on the person, writing no row', async () => {
		const w = world({ birthDate: '1990-03-14', birthDatePrecision: 'full' });
		const answer = await post(w.services, 'muteDate', { contactId: 'c1' });
		expect(answer).toEqual({ kind: 'redirect', status: 303, location: '/back/c1' });
		expect(w.birthdays).toEqual([
			{
				birthDate: '1990-03-14',
				birthDatePrecision: 'full',
				birthYearEstimate: null,
				birthdayMuted: true
			}
		]);
		expect(w.reminded).toEqual([]);
	});

	it('shows the birthday again by the switch', async () => {
		const w = world({ birthDate: '--03-14', birthDatePrecision: 'month_day', birthdayMuted: true });
		await post(w.services, 'unmuteDate', { contactId: 'c1' });
		expect(w.birthdays.map((b) => [b.birthDate, b.birthdayMuted])).toEqual([['--03-14', false]]);
	});

	it('unmutes through the row', async () => {
		const w = world({});
		await post(w.services, 'unmuteDate', { contactId: 'c1', dateId: 'row-1' });
		expect(w.reminded).toEqual([{ dateId: 'row-1', remind: true }]);
	});

	it('answers 404 for a person the viewer does not see, writing nothing', async () => {
		const w = world(null);
		const answer = await post(w.services, 'muteDate', { contactId: 'c1', dateId: 'row-1' });
		expect(answer).toMatchObject({ kind: 'error', status: 404 });
		expect(w.reminded).toEqual([]);
	});

	it('refuses to mute the birthday of a person with no birth day, with the reason', async () => {
		const w = world({ birthDate: null, birthDatePrecision: 'full' });
		const answer = await post(w.services, 'muteDate', { contactId: 'c1' });
		expect(answer).toEqual({
			kind: 'fail',
			status: 400,
			data: { dateError: 'This person has no birthday day to mute.' }
		});
		expect(w.birthdays).toEqual([]);
	});

	it('refuses a form that names nobody', async () => {
		const w = world({});
		expect(await post(w.services, 'muteDate', {})).toMatchObject({ kind: 'fail', status: 400 });
		expect(w.reminded).toEqual([]);
	});
});
