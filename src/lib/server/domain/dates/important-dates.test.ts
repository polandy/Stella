import { describe, expect, it } from 'bun:test';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { Contact } from '../contacts/contacts';
import { ContactGoneError } from '../contacts/require-visible';
import {
	addImportantDate,
	InvalidImportantDateError,
	overridesDerivedBirthday,
	removeImportantDate,
	setDateReminding,
	type ImportantDate,
	type ImportantDateRepository,
	type NewImportantDate
} from './important-dates';

const NOW = 1_700_000_000_000;
const clock: Clock = { now: () => NOW };
const ids: IdGenerator = { next: () => 'date-1' };

function fakeRepo() {
	let inserted: NewImportantDate | null = null;
	let replacesBirthYear: boolean | undefined;
	let replacesBirthday: boolean | undefined;
	const removed: { contactId: string; dateId: string }[] = [];
	const reminding: { contactId: string; dateId: string; remind: boolean; at: number }[] = [];
	let stored: ImportantDate[] = [];
	const repo: ImportantDateRepository = {
		insert: async (d, options) => {
			inserted = d;
			replacesBirthYear = options?.replacesBirthYear;
			replacesBirthday = options?.replacesBirthday;
		},
		setBirthYear: async () => true,
		listForContactVisibleTo: async () => stored,
		setRemind: async (contactId, dateId, remind, at) => {
			const known = stored.some((d) => d.id === dateId && d.contactId === contactId);
			if (known) reminding.push({ contactId, dateId, remind, at });
			return known;
		},
		remove: async (contactId, dateId) => {
			removed.push({ contactId, dateId });
		},
		listSourcesVisibleTo: async () => [],
		listBirthEstimatesVisibleTo: async () => []
	};
	return {
		repo,
		removed,
		reminding,
		hold: (dates: ImportantDate[]) => (stored = dates),
		get inserted() {
			return inserted;
		},
		get replacesBirthYear() {
			return replacesBirthYear;
		},
		get replacesBirthday() {
			return replacesBirthday;
		}
	};
}

/** Only `c1` is a person the viewer sees. */
let profile: Partial<Contact> = {};
const contacts = {
	findByIdVisibleTo: async (_viewer: unknown, id: string) =>
		id === 'c1' ? ({ id, ...profile } as Contact) : null
};
const viewer = { id: 'u1', householdId: 'h1' };

const deps = (repo: ImportantDateRepository) => ({ dates: repo, contacts, ids, clock });

describe('addImportantDate', () => {
	it('stores an anniversary, recurring and reminding by default', async () => {
		const f = fakeRepo();
		const id = await addImportantDate(deps(f.repo), {
			contactId: 'c1',
			kind: 'anniversary',
			date: '2009-06-13'
		});
		expect(id).toBe('date-1');
		expect(f.inserted).toMatchObject({
			id: 'date-1',
			contactId: 'c1',
			kind: 'anniversary',
			label: null,
			date: '2009-06-13',
			recursYearly: true,
			remind: true,
			createdAt: NOW,
			updatedAt: NOW
		});
	});

	it('accepts a date whose year is unknown', async () => {
		const f = fakeRepo();
		await addImportantDate(deps(f.repo), { contactId: 'c1', kind: 'birthday', date: '--05-20' });
		expect(f.inserted?.date).toBe('--05-20');
	});

	it('lets a birthday with its year replace an estimated birth year, and nothing else', async () => {
		const full = fakeRepo();
		await addImportantDate(deps(full.repo), {
			contactId: 'c1',
			kind: 'birthday',
			date: '1992-03-14'
		});
		expect(full.replacesBirthYear).toBe(true);

		const yearless = fakeRepo();
		await addImportantDate(deps(yearless.repo), {
			contactId: 'c1',
			kind: 'birthday',
			date: '--03-14'
		});
		expect(yearless.replacesBirthYear).toBe(false);

		const anniversary = fakeRepo();
		await addImportantDate(deps(anniversary.repo), {
			contactId: 'c1',
			kind: 'anniversary',
			date: '2009-06-13'
		});
		expect(anniversary.replacesBirthYear).toBe(false);
	});

	it('lets a birthday, with its year or without, replace the birthday there, and no other kind', async () => {
		const full = fakeRepo();
		await addImportantDate(deps(full.repo), {
			contactId: 'c1',
			kind: 'birthday',
			date: '1992-03-14'
		});
		const yearless = fakeRepo();
		await addImportantDate(deps(yearless.repo), {
			contactId: 'c1',
			kind: 'birthday',
			date: '--03-14'
		});
		const anniversary = fakeRepo();
		await addImportantDate(deps(anniversary.repo), {
			contactId: 'c1',
			kind: 'anniversary',
			date: '2009-06-13'
		});
		expect([full, yearless, anniversary].map((f) => f.replacesBirthday)).toEqual([
			true,
			true,
			false
		]);
	});

	it('trims the label of a custom date', async () => {
		const f = fakeRepo();
		await addImportantDate(deps(f.repo), {
			contactId: 'c1',
			kind: 'custom',
			label: '  Umzug  ',
			date: '2026-04-01'
		});
		expect(f.inserted?.label).toBe('Umzug');
	});

	it('keeps a muted, one-off date as asked', async () => {
		const f = fakeRepo();
		await addImportantDate(deps(f.repo), {
			contactId: 'c1',
			kind: 'custom',
			label: 'Umzug',
			date: '2026-04-01',
			recursYearly: false,
			remind: false
		});
		expect(f.inserted).toMatchObject({ recursYearly: false, remind: false });
	});

	it('refuses a custom date without a name, storing nothing', async () => {
		const f = fakeRepo();
		await expect(
			addImportantDate(deps(f.repo), { contactId: 'c1', kind: 'custom', date: '2026-04-01' })
		).rejects.toBeInstanceOf(InvalidImportantDateError);
		expect(f.inserted).toBeNull();
	});

	it('refuses a malformed date, storing nothing', async () => {
		const f = fakeRepo();
		for (const date of ['13.06.2009', '2009-6-3', 'tomorrow', '', '--0520']) {
			await expect(
				addImportantDate(deps(f.repo), { contactId: 'c1', kind: 'anniversary', date })
			).rejects.toBeInstanceOf(InvalidImportantDateError);
		}
		expect(f.inserted).toBeNull();
	});

	it('refuses an unknown kind, storing nothing', async () => {
		const f = fakeRepo();
		await expect(
			addImportantDate(deps(f.repo), {
				contactId: 'c1',
				kind: 'wedding' as never,
				date: '2009-06-13'
			})
		).rejects.toBeInstanceOf(InvalidImportantDateError);
		expect(f.inserted).toBeNull();
	});
});

describe('removeImportantDate', () => {
	it('scopes the delete to the contact it belongs to', async () => {
		const f = fakeRepo();
		await removeImportantDate(deps(f.repo), viewer, { contactId: 'c1', dateId: 'date-1' });
		expect(f.removed).toEqual([{ contactId: 'c1', dateId: 'date-1' }]);
	});

	it('refuses a person the viewer does not see, removing nothing', async () => {
		const f = fakeRepo();
		await expect(
			removeImportantDate(deps(f.repo), viewer, { contactId: 'hidden', dateId: 'date-1' })
		).rejects.toBeInstanceOf(ContactGoneError);
		expect(f.removed).toEqual([]);
	});
});

describe('calendar validity', () => {
	it('refuses a day that does not exist, storing nothing', async () => {
		const f = fakeRepo();
		for (const date of ['--02-30', '--99-99', '2026-13-01', '2026-04-31', '2026-02-30']) {
			await expect(
				addImportantDate(deps(f.repo), { contactId: 'c1', kind: 'anniversary', date })
			).rejects.toBeInstanceOf(InvalidImportantDateError);
		}
		expect(f.inserted).toBeNull();
	});

	it('keeps 29 February, which a year-less date must still allow', async () => {
		const f = fakeRepo();
		await addImportantDate(deps(f.repo), { contactId: 'c1', kind: 'anniversary', date: '--02-29' });
		expect(f.inserted?.date).toBe('--02-29');
		await addImportantDate(deps(f.repo), {
			contactId: 'c1',
			kind: 'anniversary',
			date: '2016-02-29'
		});
		expect(f.inserted?.date).toBe('2016-02-29');
	});

	it('refuses 29 February in a common year', async () => {
		const f = fakeRepo();
		await expect(
			addImportantDate(deps(f.repo), { contactId: 'c1', kind: 'anniversary', date: '2026-02-29' })
		).rejects.toBeInstanceOf(InvalidImportantDateError);
	});
});

describe('overridesDerivedBirthday', () => {
	it('is true once an explicit birthday exists', () => {
		expect(overridesDerivedBirthday([{ kind: 'birthday' }])).toBe(true);
	});

	it('is false for other kinds, so the derived birthday still shows', () => {
		expect(overridesDerivedBirthday([{ kind: 'anniversary' }, { kind: 'custom' }])).toBe(false);
		expect(overridesDerivedBirthday([])).toBe(false);
	});
});

const explicit = (over: Partial<ImportantDate>): ImportantDate => ({
	id: 'row-1',
	contactId: 'c1',
	kind: 'anniversary',
	label: null,
	date: '2010-06-13',
	recursYearly: true,
	remind: true,
	createdAt: 1,
	updatedAt: 1,
	...over
});

describe('setDateReminding', () => {
	it('mutes an explicit date by switching its remind off, and turns it back on', async () => {
		const f = fakeRepo();
		f.hold([explicit({})]);
		await setDateReminding(deps(f.repo), viewer, {
			contactId: 'c1',
			dateId: 'row-1',
			remind: false
		});
		await setDateReminding(deps(f.repo), viewer, {
			contactId: 'c1',
			dateId: 'row-1',
			remind: true
		});
		expect(f.reminding).toEqual([
			{ contactId: 'c1', dateId: 'row-1', remind: false, at: NOW },
			{ contactId: 'c1', dateId: 'row-1', remind: true, at: NOW }
		]);
		expect(f.inserted).toBeNull();
	});

	it('mutes a derived birthday by writing an explicit birthday row that does not remind', async () => {
		const f = fakeRepo();
		profile = { birthDate: '1990-03-14', birthDatePrecision: 'full' };
		await setDateReminding(deps(f.repo), viewer, { contactId: 'c1', dateId: null, remind: false });
		expect(f.inserted).toEqual({
			id: 'date-1',
			contactId: 'c1',
			kind: 'birthday',
			label: null,
			date: '1990-03-14',
			recursYearly: true,
			remind: false,
			createdAt: NOW,
			updatedAt: NOW
		});
		expect(f.replacesBirthYear).toBeFalsy();
	});

	it('mutes a derived birthday whose year is unknown, keeping the day', async () => {
		const f = fakeRepo();
		profile = { birthDate: '--03-14', birthDatePrecision: 'month_day' };
		await setDateReminding(deps(f.repo), viewer, { contactId: 'c1', dateId: null, remind: false });
		expect(f.inserted?.date).toBe('--03-14');
	});

	it('mutes a derived birthday a second time on the row that already exists, never a twin', async () => {
		const f = fakeRepo();
		profile = { birthDate: '1990-03-14', birthDatePrecision: 'full' };
		f.hold([explicit({ id: 'row-9', kind: 'birthday', date: '1990-03-14', remind: true })]);
		await setDateReminding(deps(f.repo), viewer, { contactId: 'c1', dateId: null, remind: false });
		expect(f.inserted).toBeNull();
		expect(f.reminding).toEqual([{ contactId: 'c1', dateId: 'row-9', remind: false, at: NOW }]);
	});

	it('turns a muted derived birthday back on through its row', async () => {
		const f = fakeRepo();
		profile = { birthDate: '1990-03-14', birthDatePrecision: 'full' };
		f.hold([explicit({ id: 'row-9', kind: 'birthday', date: '1990-03-14', remind: false })]);
		await setDateReminding(deps(f.repo), viewer, { contactId: 'c1', dateId: null, remind: true });
		expect(f.reminding).toEqual([{ contactId: 'c1', dateId: 'row-9', remind: true, at: NOW }]);
	});

	it('refuses a derived birthday when the person has no birth day, writing nothing', async () => {
		const f = fakeRepo();
		profile = { birthDate: '1992', birthDatePrecision: 'age' };
		await expect(
			setDateReminding(deps(f.repo), viewer, { contactId: 'c1', dateId: null, remind: false })
		).rejects.toBeInstanceOf(InvalidImportantDateError);
		expect(f.inserted).toBeNull();
	});

	it('refuses a person the viewer does not see', async () => {
		const f = fakeRepo();
		await expect(
			setDateReminding(deps(f.repo), viewer, {
				contactId: 'hidden',
				dateId: 'row-1',
				remind: false
			})
		).rejects.toBeInstanceOf(ContactGoneError);
		expect(f.reminding).toEqual([]);
	});

	it('treats a date that is already gone as nothing to do', async () => {
		const f = fakeRepo();
		await setDateReminding(deps(f.repo), viewer, {
			contactId: 'c1',
			dateId: 'gone',
			remind: false
		});
		expect(f.reminding).toEqual([]);
	});
});
