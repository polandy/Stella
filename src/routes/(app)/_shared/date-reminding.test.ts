import { describe, expect, it } from 'bun:test';
import type { Contact } from '#lib/server/domain/contacts/contacts.js';
import type { ImportantDate, NewImportantDate } from '#lib/server/domain/dates/important-dates.js';
import { answerOf, formOf, routeEvent } from '#lib/server/testing/index.js';
import type { RequestEvent } from '@sveltejs/kit';
import { dateRemindingActions } from './date-reminding';

// Mute and unmute from Home and from the person's page (docs/dev/02 §2.13.2): the form names the person, the date row is absent for a derived birthday.

const actions = dateRemindingActions((id) => `/back/${id}`);

function world(contact: Partial<Contact> | null, rows: ImportantDate[] = []) {
	const inserted: NewImportantDate[] = [];
	const reminded: { dateId: string; remind: boolean }[] = [];
	const services = {
		records: {
			importantDateDeps: {
				contacts: {
					findByIdVisibleTo: async () => (contact ? ({ id: 'c1', ...contact } as Contact) : null)
				},
				dates: {
					insert: async (d: NewImportantDate) => void inserted.push(d),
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
	return { services, inserted, reminded };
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

	it('mutes a derived birthday, which has no row, by writing one', async () => {
		const w = world({ birthDate: '1990-03-14', birthDatePrecision: 'full' });
		await post(w.services, 'muteDate', { contactId: 'c1' });
		expect(w.inserted).toMatchObject([{ kind: 'birthday', date: '1990-03-14', remind: false }]);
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

	it('refuses a derived birthday of a person with no birth day, with the reason', async () => {
		const w = world({ birthDate: null, birthDatePrecision: 'full' });
		const answer = await post(w.services, 'muteDate', { contactId: 'c1' });
		expect(answer).toEqual({
			kind: 'fail',
			status: 400,
			data: { dateError: 'This person has no birthday day to mute.' }
		});
		expect(w.inserted).toEqual([]);
	});

	it('refuses a form that names nobody', async () => {
		const w = world({});
		expect(await post(w.services, 'muteDate', {})).toMatchObject({ kind: 'fail', status: 400 });
		expect(w.reminded).toEqual([]);
	});
});
