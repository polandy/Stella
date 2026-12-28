import { describe, expect, it } from 'bun:test';
import {
	birthdayChoice,
	birthdayFormStart,
	birthdayProblem,
	birthdayToSave,
	guessedNow,
	type BirthdayEntry
} from './birthday-choice';

const TODAY = '2026-12-28';
const entry = (over: Partial<BirthdayEntry>): BirthdayEntry => ({
	day: '',
	month: '',
	year: '',
	age: '',
	guessed: false,
	...over
});

describe('birthdayChoice', () => {
	it('is a whole date when day, month and year are given', () => {
		expect(birthdayChoice(entry({ day: '14', month: '3', year: '1990' }), TODAY)).toEqual({
			kind: 'date',
			date: '1990-03-14',
			estimate: null,
			canGuess: false
		});
	});

	it('is a day without a year when the year is left blank and there is no age', () => {
		expect(birthdayChoice(entry({ day: '14', month: '3' }), TODAY)).toEqual({
			kind: 'date',
			date: '--03-14',
			estimate: null,
			canGuess: false
		});
	});

	it('works the year out from an age beside a day, a birthday still to come counting one less', () => {
		expect(birthdayChoice(entry({ day: '14', month: '3', age: '36' }), TODAY)).toEqual({
			kind: 'date',
			date: '1990-03-14',
			estimate: null,
			canGuess: true
		});
		expect(birthdayChoice(entry({ day: '30', month: '12', age: '36' }), TODAY)).toMatchObject({
			date: '1989-12-30'
		});
	});

	it('keeps the day without a year and an estimate when the age is only estimated', () => {
		expect(
			birthdayChoice(entry({ day: '14', month: '3', age: '34', guessed: true }), TODAY)
		).toEqual({ kind: 'date', date: '--03-14', estimate: '1992', canGuess: true });
	});

	it('is an estimate alone when only an age is given, however the box stands', () => {
		const expected = { kind: 'estimate' as const, date: null, estimate: '1992', canGuess: false };
		expect(birthdayChoice(entry({ age: '34' }), TODAY)).toEqual(expected);
		expect(birthdayChoice(entry({ age: '34', guessed: true }), TODAY)).toEqual(expected);
	});

	it('lets the year win over an age and offers no estimate box beside it', () => {
		expect(
			birthdayChoice(
				entry({ day: '14', month: '3', year: '1990', age: '20', guessed: true }),
				TODAY
			)
		).toEqual({ kind: 'date', date: '1990-03-14', estimate: null, canGuess: false });
	});

	it('is nothing yet for an empty form and for a half-filled day', () => {
		expect(birthdayChoice(entry({}), TODAY)).toEqual({
			kind: 'none',
			date: null,
			estimate: null,
			canGuess: false
		});
		expect(birthdayChoice(entry({ day: '14' }), TODAY)).toMatchObject({ kind: 'none' });
	});

	it('is nothing for an impossible day or an age that is no whole number', () => {
		expect(birthdayChoice(entry({ day: '31', month: '2' }), TODAY).kind).toBe('none');
		expect(birthdayChoice(entry({ age: 'x' }), TODAY).kind).toBe('none');
		expect(birthdayChoice(entry({ age: '151' }), TODAY).kind).toBe('none');
	});

	it('reads an age with a leading zero', () => {
		expect(birthdayChoice(entry({ day: '14', month: '3', age: '04' }), TODAY)).toMatchObject({
			date: '2022-03-14'
		});
	});
});

describe('birthdayFormStart', () => {
	it('starts empty for no birthday', () => {
		expect(birthdayFormStart({ birthday: null, estimate: null }, TODAY)).toEqual(entry({}));
	});

	it('starts with the three parts of a whole date and no age', () => {
		expect(birthdayFormStart({ birthday: '1990-03-14', estimate: null }, TODAY)).toEqual(
			entry({ day: '14', month: '3', year: '1990' })
		);
	});

	it('starts a day with an estimate on the age and ticks the box', () => {
		expect(birthdayFormStart({ birthday: '--03-14', estimate: '1992' }, TODAY)).toEqual(
			entry({ day: '14', month: '3', age: '34', guessed: true })
		);
	});

	it('starts an estimate alone on the age, box ticked', () => {
		expect(birthdayFormStart({ birthday: null, estimate: '1992' }, TODAY)).toEqual(
			entry({ age: '34', guessed: true })
		);
	});

	it('starts a day without year or estimate with the day alone', () => {
		expect(birthdayFormStart({ birthday: '--03-14', estimate: null }, TODAY)).toEqual(
			entry({ day: '14', month: '3' })
		);
	});
});

describe('birthdayProblem', () => {
	it('names nothing for an empty form, a whole date, a day alone or an age alone', () => {
		expect(birthdayProblem(entry({}))).toBeNull();
		expect(birthdayProblem(entry({ day: '14', month: '3', year: '1990' }))).toBeNull();
		expect(birthdayProblem(entry({ day: '14', month: '3' }))).toBeNull();
		expect(birthdayProblem(entry({ age: '34' }))).toBeNull();
		expect(birthdayProblem(entry({ day: '14', month: '3', age: '34' }))).toBeNull();
	});

	it('says a day that is not in the calendar is none', () => {
		expect(birthdayProblem(entry({ day: '31', month: '2' }))).toBe('noSuchDay');
		expect(birthdayProblem(entry({ day: '14', month: '3', year: '90' }))).toBe('noSuchDay');
	});

	it('asks for the whole day while day or month is missing', () => {
		expect(birthdayProblem(entry({ day: '14' }))).toBe('incomplete');
		expect(birthdayProblem(entry({ year: '1990' }))).toBe('incomplete');
	});

	it('asks for a whole age, alone or beside a day', () => {
		expect(birthdayProblem(entry({ age: 'x' }))).toBe('ageUnreadable');
		expect(birthdayProblem(entry({ day: '14', month: '3', age: '3.5' }))).toBe('ageUnreadable');
	});

	it('ignores an age once a year is given, as the choice does', () => {
		expect(birthdayProblem(entry({ day: '14', month: '3', year: '1990', age: 'x' }))).toBeNull();
	});
});

describe('guessedNow', () => {
	it('ticks the box for an age alone, whatever it said', () => {
		expect(guessedNow(entry({ age: '34' }), TODAY)).toBe(true);
	});

	it('keeps the box as it was once a day stands beside the age', () => {
		expect(guessedNow(entry({ day: '14', month: '3', age: '34', guessed: true }), TODAY)).toBe(
			true
		);
		expect(guessedNow(entry({ day: '14', month: '3', age: '34' }), TODAY)).toBe(false);
	});

	it('leaves an empty form and an unreadable age as they were', () => {
		expect(guessedNow(entry({}), TODAY)).toBe(false);
		expect(guessedNow(entry({ age: 'x' }), TODAY)).toBe(false);
	});

	it('so an age typed first and a day after it saves as a day with the estimate', () => {
		const alone = entry({ age: '34' });
		const dayAfter = { ...alone, guessed: guessedNow(alone, TODAY), day: '14', month: '3' };
		expect(birthdayChoice({ ...dayAfter, guessed: guessedNow(dayAfter, TODAY) }, TODAY)).toEqual({
			kind: 'date',
			date: '--03-14',
			estimate: '1992',
			canGuess: true
		});
	});
});

describe('birthdayToSave', () => {
	const ahead = { birthday: '--03-14', estimate: '2027' };

	it('keeps an estimate whose year is still to come when the form is saved untouched', () => {
		const start = birthdayFormStart(ahead, TODAY);
		expect(start.age).toBe('');
		expect(birthdayToSave(start, ahead, TODAY)).toEqual({ date: '--03-14', estimate: '2027' });
	});

	it('keeps it beside a day changed while the age stays untouched', () => {
		const changed = { ...birthdayFormStart(ahead, TODAY), day: '15' };
		expect(birthdayToSave(changed, ahead, TODAY)).toEqual({ date: '--03-15', estimate: '2027' });
	});

	it('keeps such an estimate alone when nothing was typed', () => {
		const alone = { birthday: null, estimate: '2027' };
		expect(birthdayToSave(birthdayFormStart(alone, TODAY), alone, TODAY)).toEqual({
			date: null,
			estimate: '2027'
		});
	});

	it('drops it once a year answers the age', () => {
		const dated = { ...birthdayFormStart(ahead, TODAY), year: '1990' };
		expect(birthdayToSave(dated, ahead, TODAY)).toEqual({ date: '1990-03-14', estimate: null });
	});

	it('sends what is typed once an age is typed, and nothing for a form that is no birthday', () => {
		const typed = { ...birthdayFormStart(ahead, TODAY), age: '30', guessed: true };
		expect(birthdayToSave(typed, ahead, TODAY)).toEqual({ date: '--03-14', estimate: '1996' });
		const held = { birthday: '--03-14', estimate: '1992' };
		expect(birthdayToSave(entry({ day: '14', month: '3' }), held, TODAY)).toEqual({
			date: '--03-14',
			estimate: null
		});
		expect(birthdayToSave(entry({ day: '31', month: '2' }), held, TODAY)).toEqual({
			date: null,
			estimate: null
		});
	});
});
