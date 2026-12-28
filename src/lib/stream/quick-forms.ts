import { dayParts } from '../dates/calendar';
import { addDays } from '../dates/month';
import { isKnownByMoreThanAFirstName } from '../people/new-person';
import type { SelectablePerson } from '../people/select';
import { quickDays } from '../when/quick-picks';
import { ageOn } from '../when/resolve';
import { WHEN_AGE_MAX, WHEN_AGE_MIN } from '../when/when';

// The checks, the day and the when of the write field's short forms (docs/dev/02 §2.22.1).

export type DueChoice = 'today' | 'tomorrow' | 'week' | 'none';
export type GiftChoice = 'any' | 'birthday' | 'christmas';
export type QuickProblem = 'person' | 'title';

const DAYS_AHEAD = { today: 0, tomorrow: 1, week: 7 } as const;

/** The ISO day a to-do is due by, or '' for none. */
export function dueOnFor(choice: DueChoice, today: string): string {
	return choice === 'none' ? '' : addDays(today, DAYS_AHEAD[choice]);
}

/** Whom a gift is for: the birth date on record is a day, a day without a year, or a year alone. */
type Recipient = Pick<SelectablePerson, 'recordedBirth'> | undefined;

const partialOf = (birthDate: string) => ({
	value: birthDate,
	precision: birthDate.startsWith('--') ? ('month_day' as const) : ('full' as const)
});

function nextBirthday(person: Recipient, today: string): string | null {
	if (!person?.recordedBirth) return null;
	return quickDays(['birthday'], partialOf(person.recordedBirth), today)[0]?.on ?? null;
}

/** Whether *Birthday* can be offered: it needs a day and a month. */
export function birthdayKnown(person: Recipient, today: string): boolean {
	return nextBirthday(person, today) !== null;
}

/** The when fields `addGift` reads for a choice (docs/dev/02 §2.25.8). */
export function giftWhenFields(
	choice: GiftChoice,
	person: Recipient,
	today: string
): Record<string, string> {
	if (choice === 'any') return {};
	const on =
		choice === 'christmas'
			? quickDays(['christmas'], null, today)[0]?.on
			: nextBirthday(person, today);
	if (!on) return {};
	const birthDate = person?.recordedBirth;
	if (choice === 'birthday' && birthDate) {
		// An age is stored where one can be named, so a corrected birthday moves the idea along.
		const born = partialOf(birthDate);
		const year = dayParts(birthDate)?.year;
		const age = year ? (ageOn(born, on) ?? 0) : 0;
		if (age >= WHEN_AGE_MIN && age <= WHEN_AGE_MAX) {
			return { whenKind: 'at_age', whenAge: String(age) };
		}
	}
	return { whenKind: 'on_date', whenOn: on };
}

interface QuickEntry {
	contactId: string;
	title: string;
}

function problemOf({ contactId, title }: QuickEntry): QuickProblem | null {
	if (!contactId) return 'person';
	return title.trim() ? null : 'title';
}

export const checkQuickGift: (entry: QuickEntry) => QuickProblem | null = problemOf;
export const checkQuickTodo: (entry: QuickEntry) => QuickProblem | null = problemOf;

export type QuickPersonProblem = 'firstName' | 'knowThemBy';

/** The full form's rule, asked before anything is sent (ADR-060). */
export function checkQuickPerson(entry: {
	firstName: string;
	lastName: string;
	description: string;
}): QuickPersonProblem | null {
	if (!entry.firstName.trim()) return 'firstName';
	return isKnownByMoreThanAFirstName(entry) ? null : 'knowThemBy';
}
