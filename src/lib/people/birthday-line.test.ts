import { describe, expect, it } from 'bun:test';
import { birthdayLineOf, type BirthdayHeld } from './birthday-line';

const TODAY = '2026-12-28';
const held = (over: Partial<BirthdayHeld>): BirthdayHeld => ({
	birthday: null,
	estimatedBirthYear: null,
	muted: false,
	isDeceased: false,
	leaving: false,
	...over
});

describe('birthdayLineOf', () => {
	it('offers Enter and nothing else for no birthday', () => {
		expect(birthdayLineOf(held({}), TODAY)).toEqual({
			fact: null,
			canEnter: true,
			canChange: false,
			showSwitch: false,
			switchOn: false
		});
	});

	it('reads a whole day with its age and offers change, remove and the switch', () => {
		const line = birthdayLineOf(held({ birthday: '1990-03-14' }), TODAY);
		expect(line).toMatchObject({
			fact: { kind: 'day', date: '1990-03-14', age: 36 },
			canEnter: false,
			canChange: true,
			showSwitch: true,
			switchOn: true
		});
	});

	it('shows the switch off for a muted birthday', () => {
		expect(birthdayLineOf(held({ birthday: '--03-14', muted: true }), TODAY)).toMatchObject({
			showSwitch: true,
			switchOn: false
		});
	});

	it('shows an estimate beside a day as an estimated age', () => {
		expect(
			birthdayLineOf(held({ birthday: '--03-14', estimatedBirthYear: '1992' }), TODAY).fact
		).toEqual({ kind: 'day', date: '--03-14', age: null, estimatedAge: 34 });
	});

	it('gives a birthday on its way out no way to enter, change or switch, so a new value cannot be overtaken by the removal', () => {
		const line = birthdayLineOf(held({ birthday: '1990-03-14', leaving: true }), TODAY);
		expect(line).toEqual({
			fact: null,
			canEnter: false,
			canChange: false,
			showSwitch: false,
			switchOn: false
		});
	});

	it('does the same for an estimate on its way out', () => {
		const line = birthdayLineOf(held({ estimatedBirthYear: '1992', leaving: true }), TODAY);
		expect(line).toMatchObject({ fact: null, canEnter: false, canChange: false });
	});

	it('gives a deceased person no age, an estimate reading as a year only, and no switch', () => {
		const alone = birthdayLineOf(held({ estimatedBirthYear: '1940', isDeceased: true }), TODAY);
		expect(alone.fact).toEqual({ kind: 'estimate', year: '1940', age: null });
		expect(alone.showSwitch).toBe(false);
		const day = birthdayLineOf(held({ birthday: '1950-03-04', isDeceased: true }), TODAY);
		expect(day.fact).toEqual({ kind: 'day', date: '1950-03-04', age: null, estimatedAge: null });
		expect(day).toMatchObject({ canChange: true, showSwitch: false });
	});
});
