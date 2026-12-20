import { isRealCalendarDay } from '../dates/calendar';
import { birthYearFromAge, estimateFromAge } from '../dates/field';
import { foldName } from '../immich/match';

// A person fact (docs/dev/02 §2.28.10) is weighed against what is on record: the same value is no suggestion, a different one shows old → new.

/** Kinds that record a fact on the person rather than something that happened. */
export const PERSON_FACT_KINDS: readonly string[] = ['birthday', 'school'];

/** The month the school and kindergarten year starts in, which dates a stage. */
export const SCHOOL_YEAR_START_MONTH = 8;

const two = (n: number) => String(n).padStart(2, '0');

/** The school year `today` falls in, as `2026/27`. */
export function schoolYearOf(today: string): string {
	const year = Number(today.slice(0, 4));
	const month = Number(today.slice(5, 7));
	const start = month >= SCHOOL_YEAR_START_MONTH ? year : year - 1;
	return `${start}/${two((start + 1) % 100)}`;
}

/** A stage with the school year it was said in, so it cannot silently go stale: `2. Klasse (2026/27)`. */
export const withSchoolYear = (stage: string, today: string): string =>
	`${stage.trim()} (${schoolYearOf(today)})`;

/** The stage without its school year, to compare two stages by. */
const stageOf = (value: string): string => foldName(value.replace(/\s*\(\d{4}\/\d{2}\)\s*$/, ''));

/** A yearless birthday (`--MM-DD`) with the year an age now gives it; null when that day does not exist in that year (29 February). */
export function birthdayFromAge(yearless: string, age: number, today: string): string | null {
	const month = yearless.slice(2, 4);
	const day = yearless.slice(5, 7);
	const year = birthYearFromAge({ day, month, year: '' }, String(age), today);
	const full = `${year}-${month}-${day}`;
	return year && isRealCalendarDay(full) ? full : null;
}

/** The birth year an age alone gives: this year less the age, as the person page estimates it. */
export const birthYearOfAge = (age: number, today: string): string | null =>
	estimateFromAge(String(age), today) || null;

/** What is on record of the person, as the member sees it. */
export interface RecordedFacts {
	/** The birthday the person page shows: `YYYY-MM-DD` or `--MM-DD`. */
	birthday: string | null;
	/** An estimated birth year, held only while no day is on record. */
	birthYear: string | null;
	school: string | null;
}

/** The person fact a proposal carries, as far as this weighing needs it. */
export interface FactProposal {
	kind: string;
	text: string;
	day: string | null;
	age: number | null;
	birthYear: string | null;
	previous: string | null;
}

const monthDay = (day: string) => day.slice(-5);

/** The proposal against the record: null when it says nothing new, else with `previous` set to the value it replaces; an age alone takes the recorded day. */
export function againstRecord<P extends FactProposal>(
	proposal: P,
	recorded: RecordedFacts,
	today: string
): P | null {
	if (proposal.kind === 'school') {
		if (recorded.school === null) return proposal;
		return stageOf(recorded.school) === stageOf(proposal.text)
			? null
			: { ...proposal, previous: recorded.school };
	}
	if (proposal.kind !== 'birthday') return proposal;
	const known = recorded.birthday;
	if (proposal.day === null) {
		if (known === null)
			return recorded.birthYear === proposal.birthYear
				? null
				: { ...proposal, previous: recorded.birthYear };
		// An age with a day on record dates that day, as the estimate would be refused.
		const day = known.startsWith('--') ? known : `--${monthDay(known)}`;
		const full = proposal.age === null ? null : birthdayFromAge(day, proposal.age, today);
		if (full === null || full === known) return null;
		return { ...proposal, day: full, birthYear: null, previous: known };
	}
	// Only a full day replaces an estimated year; a yearless one sits beside it.
	if (known === null)
		return recorded.birthYear === null || proposal.day.startsWith('--')
			? proposal
			: { ...proposal, previous: recorded.birthYear };
	const same =
		known === proposal.day ||
		(proposal.day.startsWith('--') && monthDay(known) === monthDay(proposal.day));
	return same ? null : { ...proposal, previous: known };
}
