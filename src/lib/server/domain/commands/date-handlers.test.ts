import { beforeEach, describe, expect, it } from 'bun:test';
import type { Locale } from '../../../i18n/locales';
import { inEnglish } from '../../../i18n/phrase';
import * as schema from '../../db/schema';
import { createServices } from '../../services/app-services';
import { changeSetCommands as add, changeSetDb, commandWith } from '../testing/change-set-db';
import { ContactGoneError } from '../contacts/require-visible';
import { dispatchCommand } from './dispatch';

// A birthday an older app still sends as `date.add` goes by the migration's rule (docs/dev/02 §2.13.2, ADR-152).

const { contact, importantDate } = schema;
type Columns = Partial<
	Pick<
		typeof contact.$inferSelect,
		'birthDate' | 'birthDatePrecision' | 'birthYearEstimate' | 'birthdayMuted'
	>
>;
type Payload = ReturnType<typeof add.birthday>['payload'];

let world: ReturnType<typeof changeSetDb>;
let sent = 0;
beforeEach(() => {
	world = changeSetDb(createServices);
	sent = 0;
});

const NOTHING = {
	birthDate: null,
	birthDatePrecision: 'full',
	birthYearEstimate: null,
	birthdayMuted: 0
} as const;
const store = (birth: Columns) =>
	world.db
		.update(contact)
		.set({ ...NOTHING, ...birth })
		.run();

/** Sends it as a new command each time, as a device that lost the answer and its id would. */
function send(date: string, over: Partial<Payload> = {}, locale: Locale = 'en') {
	world.clock.advance(3_600_000);
	const { payload } = add.birthday(date);
	const command = { ...commandWith('date.add', { ...payload, ...over }), id: `cmd-${++sent}` };
	const actor = { userId: 'u1', householdId: 'h1', locale };
	return dispatchCommand(world.commandDeps, actor, command);
}
const applied = { status: 'applied', result: { dateId: null }, repeated: false } as const;

const profile = () => {
	const [row] = world.db.select().from(contact).all();
	if (!row) throw new Error('Lea is gone');
	const { birthDate, birthDatePrecision, birthYearEstimate, birthdayMuted } = row;
	return { birthDate, birthDatePrecision, birthYearEstimate, birthdayMuted };
};
const dates = () =>
	world.db
		.select()
		.from(importantDate)
		.all()
		.map(({ kind, label, date, recursYearly, remind }) => ({
			kind,
			label,
			date,
			recursYearly,
			remind
		}));
const everything = () => [
	world.db.select().from(contact).all(),
	world.db.select().from(importantDate).all()
];
const other = (date: string, label = 'Other birthday') => ({
	kind: 'custom' as const,
	label,
	date,
	recursYearly: 1,
	remind: 0
});

const full = { birthDate: '1984-03-12', birthDatePrecision: 'full' } as const;
const yearless = { birthDate: '--03-12', birthDatePrecision: 'month_day' } as const;
const yearOnly = { birthDate: '1984', birthDatePrecision: 'year' } as const;

describe('a birthday sent as date.add', () => {
	it.each<[string, Columns, string, Columns, ReturnType<typeof other>[]]>([
		['none stored: it is the birthday', {}, '1984-03-12', full, []],
		['none stored, without a year', {}, '--03-12', yearless, []],
		['the same day', full, '1984-03-12', full, []],
		['the same day without its year keeps the year', full, '--03-12', full, []],
		[
			'another full day wins, the stored one stays beside it',
			full,
			'1990-05-01',
			{ ...full, birthDate: '1990-05-01' },
			[other('1984-03-12')]
		],
		[
			'another day without a year takes the stored year',
			full,
			'--05-01',
			{ ...full, birthDate: '1984-05-01' },
			[other('1984-03-12')]
		],
		['a year for the day already stored', yearless, '1984-03-12', full, []],
		[
			'another day over one without a year',
			yearless,
			'--05-01',
			{ ...yearless, birthDate: '--05-01' },
			[other('--03-12')]
		],
		['a day for the year already stored', yearOnly, '--03-12', full, []],
		[
			'another year than the one stored alone',
			yearOnly,
			'1990-05-01',
			{ ...full, birthDate: '1990-05-01' },
			[other('--05-01', 'Other birthday: 1984')]
		],
		[
			'29 February in a year without it',
			{ ...full, birthDate: '1985-03-12' },
			'--02-29',
			{ birthDate: '--02-29', birthDatePrecision: 'month_day', birthYearEstimate: '1985' },
			[other('1985-03-12')]
		],
		['a full day clears an estimate', { birthYearEstimate: '1985' }, '1984-03-12', full, []],
		[
			'a day without a year stands beside an estimate',
			{ birthYearEstimate: '1985' },
			'--03-12',
			{ ...yearless, birthYearEstimate: '1985' },
			[]
		]
	])('%s, and sent again changes nothing more', async (_, stored, date, after, others) => {
		store(stored);
		expect(await send(date)).toEqual(applied);
		expect(profile()).toEqual({ ...NOTHING, ...after });
		expect(dates()).toEqual(others);

		const once = everything();
		expect(await send(date)).toEqual(applied);
		expect(everything()).toEqual(once);
	});

	it('already stored, it does not touch the person', async () => {
		store(full);
		const before = everything();
		await send('--03-12');
		expect(everything()).toEqual(before);
	});

	it('with its own words also stays as a muted date, once', async () => {
		store(full);
		await send('1984-03-12', { label: ' Big party ' });
		await send('1984-03-12', { label: 'Big party' });
		expect(profile()).toEqual({ ...NOTHING, ...full });
		expect(dates()).toEqual([other('1984-03-12', 'Big party')]);
	});

	it.each<[string, Partial<typeof importantDate.$inferInsert>]>([
		['of that day under another name', { label: 'Baptism' }],
		['of that name on another day', { date: '1983-03-12' }],
		['of that day and name, but one-time', { recursYearly: 0 }],
		['of another kind on that day', { kind: 'anniversary' }]
	])('keeps the day that loses beside a date %s', async (_, over) => {
		store(full);
		const there = { id: 'there', contactId: 'lea', createdAt: 1, updatedAt: 1 };
		const known = { ...other('1984-03-12'), ...over };
		world.db
			.insert(importantDate)
			.values({ ...there, ...known })
			.run();
		await send('1990-05-01');
		expect(dates()).toHaveLength(2);
		expect(dates()).toEqual(expect.arrayContaining([known, other('1984-03-12')]));
	});

	it('does not keep a day twice that already stands as Other birthday', async () => {
		store(full);
		const there = { id: 'there', contactId: 'lea', createdAt: 1, updatedAt: 1 };
		world.db
			.insert(importantDate)
			.values({ ...there, ...other('1984-03-12') })
			.run();
		await send('1990-05-01');
		expect(profile()).toEqual({ ...NOTHING, ...full, birthDate: '1990-05-01' });
		expect(dates()).toEqual([other('1984-03-12')]);
	});

	it('counts blank words as none', async () => {
		await send('1984-03-12', { label: '  ' });
		expect(profile()).toEqual({ ...NOTHING, ...full });
		expect(dates()).toEqual([]);
	});

	it('sent muted mutes the birthday, and a muted one stays muted', async () => {
		await send('1984-03-12', { remind: false });
		expect(profile()).toEqual({ ...NOTHING, ...full, birthdayMuted: 1 });
		await send('1984-03-12');
		expect(profile()).toEqual({ ...NOTHING, ...full, birthdayMuted: 1 });
	});

	it('sent muted mutes the same day already stored and shown', async () => {
		store(full);
		await send('1984-03-12', { remind: false });
		expect(profile()).toEqual({ ...NOTHING, ...full, birthdayMuted: 1 });
		expect(dates()).toEqual([]);
	});

	it('sent as one-time is the birthday, muted, and stays as a one-time date', async () => {
		await send('1984-03-12', { recursYearly: false });
		await send('1984-03-12', { recursYearly: false });
		expect(profile()).toEqual({ ...NOTHING, ...full, birthdayMuted: 1 });
		expect(dates()).toEqual([{ ...other('1984-03-12'), recursYearly: 0 }]);
	});

	it('names what it keeps in the language of the sender', async () => {
		store(full);
		await send('1990-05-01', {}, 'de');
		expect(dates()).toEqual([other('1984-03-12', 'Anderer Geburtstag')]);
	});

	it.each(['birthday', 'anniversary'] as const)(
		'for a person the sender does not see (%s) is refused, nothing written',
		async (kind) => {
			world.db.update(contact).set({ createdBy: 'u2', visibility: 'private' }).run();
			store(full);
			const before = everything();
			const outcome = await send('1990-05-01', { kind });
			if (outcome.status !== 'refused') throw new Error(`${kind} was ${outcome.status}`);
			expect(outcome.error).toBeInstanceOf(ContactGoneError);
			expect(everything()).toEqual(before);
		}
	);

	it.each([
		['1984-02-30', 'There is no such day in the calendar: 1984-02-30.'],
		['12 March', 'A date must be YYYY-MM-DD, or --MM-DD without a year.']
	])('that is no day (%s) is refused with a reason, nothing written', async (date, reason) => {
		store(full);
		const before = everything();
		const outcome = await send(date);
		if (outcome.status !== 'refused') throw new Error(`${date} was ${outcome.status}`);
		expect(outcome.error?.name).toBe('InvalidBirthdayError');
		expect(inEnglish(outcome.reason)).toBe(reason);
		expect(everything()).toEqual(before);
	});
});
