import {
	birthYearFromAge,
	dateProblem,
	estimateFromAge,
	isoToParts,
	partsToIso,
	wholeAge,
	type DateProblem
} from './field';
import { estimatedAge } from './partial-date';

// What the birthday form means by what is typed: a date, a day with an estimated year, an estimate alone, or nothing yet (docs/dev/02 §2.13.2).

/** The form as typed. */
export interface BirthdayEntry {
	day: string;
	month: string;
	year: string;
	age: string;
	/** The age is only a rough one: a day beside it stays without a year. */
	guessed: boolean;
}

export interface BirthdayChoice {
	kind: 'date' | 'estimate' | 'none';
	/** `YYYY-MM-DD` or `--MM-DD`; null for an estimate alone or nothing. */
	date: string | null;
	/** The estimated birth year beside a day without a year, or alone. */
	estimate: string | null;
	/** Whether the box *the age is only estimated* applies: a day and an age, with no year. */
	canGuess: boolean;
}

const NONE: BirthdayChoice = { kind: 'none', date: null, estimate: null, canGuess: false };

/** What saving the form as it stands would keep; `none` while it is not yet a birthday. */
export function birthdayChoice(entry: BirthdayEntry, today: string): BirthdayChoice {
	const age = entry.age.trim();
	const parts = { day: entry.day, month: entry.month, year: entry.year };
	const empty = !parts.day.trim() && !parts.month.trim() && !parts.year.trim();
	if (empty) {
		const estimate = estimateFromAge(age, today);
		return estimate === '' ? NONE : { kind: 'estimate', date: null, estimate, canGuess: false };
	}
	const hasYear = parts.year.trim() !== '';
	if (dateProblem(parts, { allowYearUnknown: true }) !== null) return NONE;
	if (!hasYear && age !== '' && estimateFromAge(age, today) === '') return NONE;
	if (hasYear || age === '') {
		const date = partsToIso(parts);
		return date === '' ? NONE : { kind: 'date', date, estimate: null, canGuess: false };
	}
	if (entry.guessed) {
		const estimate = estimateFromAge(age, today);
		const date = partsToIso({ ...parts, year: '' });
		return date === '' || estimate === '' ? NONE : { kind: 'date', date, estimate, canGuess: true };
	}
	const year = birthYearFromAge(parts, age, today);
	const date = year === '' ? '' : partsToIso({ ...parts, year });
	return date === '' ? NONE : { kind: 'date', date, estimate: null, canGuess: true };
}

/** The box as it should stand: an age alone is an estimate, so it is ticked, and stays so when a day follows. */
export function guessedNow(entry: BirthdayEntry, today: string): boolean {
	return birthdayChoice(entry, today).kind === 'estimate' || entry.guessed;
}

/** Why the form as typed is not yet a birthday; null while nothing is wrong. */
export function birthdayProblem(entry: BirthdayEntry): DateProblem | null {
	const age = entry.age.trim();
	const parts = { day: entry.day, month: entry.month, year: entry.year };
	const hasYear = parts.year.trim() !== '';
	const problem = dateProblem(parts, { allowYearUnknown: true });
	if (problem !== null) return problem;
	return !hasYear && age !== '' && wholeAge(age) === null ? 'ageUnreadable' : null;
}

/** What the form shows when it opens on the birthday the profile holds. */
export function birthdayFormStart(
	held: { birthday: string | null; estimate: string | null },
	today: string
): BirthdayEntry {
	const parts =
		held.birthday === null ? { day: '', month: '', year: '' } : isoToParts(held.birthday);
	const age = held.estimate === null ? null : estimatedAge(held.estimate, today);
	return {
		...parts,
		age: age === null ? '' : String(age),
		guessed: age !== null
	};
}

/** What saving sends: the choice, except that an estimate the form could not show as an age (a year still to come) stays while the age is left blank. */
export function birthdayToSave(
	entry: BirthdayEntry,
	held: { birthday: string | null; estimate: string | null },
	today: string
): { date: string | null; estimate: string | null } {
	const choice = birthdayChoice(entry, today);
	const unshown =
		held.estimate !== null && birthdayFormStart(held, today).age === '' && entry.age.trim() === '';
	if (!unshown) return { date: choice.date, estimate: choice.estimate };
	if (choice.kind === 'date') {
		return { date: choice.date, estimate: choice.date?.startsWith('--') ? held.estimate : null };
	}
	const blank = !entry.day.trim() && !entry.month.trim() && !entry.year.trim();
	return blank ? { date: null, estimate: held.estimate } : { date: null, estimate: null };
}
