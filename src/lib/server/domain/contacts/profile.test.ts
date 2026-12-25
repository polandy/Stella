import { describe, expect, it } from 'bun:test';
import type { ImportantDate } from '../dates/important-dates';
import { contactRepositoryWith, fixedClock } from '../testing';
import type { Contact, Death } from './contacts';
import { InvalidDeathDayError, setDeath, setJob } from './profile';

const NOW = Date.UTC(2026, 11, 23, 9);
const viewer = { id: 'u1', householdId: 'h1' };

/** Rosa with what a test is about, or nobody; the writes are what the port was handed. */
function rosa(fields: Partial<Contact> | null = {}, birthdays: string[] = []) {
	const written: { death: Death; at: number }[] = [];
	const jobs: unknown[] = [];
	const person = {
		id: 'rosa',
		birthDate: null,
		birthDatePrecision: 'full',
		jobTitle: 'Nurse',
		company: 'City hospital',
		...fields
	} as Contact;
	const deps = {
		contacts: contactRepositoryWith({
			findByIdVisibleTo: async (_viewer, id) => (fields && id === 'rosa' ? person : null),
			setDeath: async (_viewer, _id, death, at) => {
				written.push({ death, at });
				return true;
			},
			setJob: async (_viewer, _id, job) => {
				jobs.push(job);
				return true;
			}
		}),
		dates: {
			listForContactVisibleTo: async () =>
				birthdays.map((date) => ({ kind: 'birthday', date }) as ImportantDate)
		},
		guardTakeBack: async () => {},
		clock: fixedClock(NOW)
	};
	const die = (day: string | null, deceased = true) =>
		setDeath(deps, viewer, 'rosa', { deceased, day });
	return { deps, die, written, jobs };
}

describe('setDeath', () => {
	it('records the day, or only that they died', async () => {
		const { die, written } = rosa();
		expect([await die('2026-12-18'), await die(null)]).toEqual([true, true]);
		expect(written).toEqual([
			{ death: { isDeceased: true, deathDate: '2026-12-18' }, at: NOW },
			{ death: { isDeceased: true, deathDate: null }, at: NOW }
		]);
	});

	it('takes it back together with its day, whatever day is sent along', async () => {
		const { die, written } = rosa({ isDeceased: true, deathDate: '2026-12-18' });
		expect(await die('2026-12-18', false)).toBe(true);
		expect(written).toEqual([{ death: { isDeceased: false, deathDate: null }, at: NOW }]);
	});

	it('takes today and the birthday itself, but no day ahead, before it, or not in the calendar', async () => {
		const born = { birthDate: '1950-03-04' };
		for (const day of ['2026-12-23', '1950-03-04']) {
			const { die, written } = rosa(born);
			await die(day);
			expect(written.map(({ death }) => death.deathDate)).toEqual([day]);
		}
		for (const day of ['2026-12-24', '1950-03-03', '2026-02-30']) {
			const { die, written } = rosa(born);
			await expect(die(day)).rejects.toBeInstanceOf(InvalidDeathDayError);
			expect(written).toEqual([]);
		}
	});

	it('compares with the birthday entered as a date before the one of the profile', async () => {
		const { die } = rosa({ birthDate: '1950-03-04' }, ['1960-03-04']);
		await expect(die('1955-01-01')).rejects.toBeInstanceOf(InvalidDeathDayError);
	});

	it('compares with no birthday whose year is not known', async () => {
		for (const [birthDate, birthDatePrecision] of [
			['--03-04', 'month_day'],
			['1950', 'age']
		] as const) {
			const { die, written } = rosa({ birthDate, birthDatePrecision });
			await die('1949-01-01');
			expect(written).toHaveLength(1);
		}
	});

	it('writes nothing for a person the viewer does not see', async () => {
		const { die, written } = rosa(null);
		expect(await die('2026-12-18')).toBe(false);
		expect(written).toEqual([]);
	});
});

describe('setJob with a part left out', () => {
	it('keeps the part on record', async () => {
		const { deps, jobs } = rosa();
		await setJob(deps, viewer, 'rosa', { jobTitle: ' Doctor ' });
		await setJob(deps, viewer, 'rosa', { company: null });
		expect(jobs).toEqual([
			{ jobTitle: 'Doctor', company: 'City hospital' },
			{ jobTitle: 'Nurse', company: null }
		]);
	});
});
