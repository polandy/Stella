import { ISO_DAY } from '../commands/payload-fields';
import { isRealCalendarDay } from '../dates/calendar';
import { birthYearFromAge, estimateFromAge } from '../dates/field';
import { foldName } from '../immich/match';
import type { ContactFieldKind } from '../people/contact-fields';
import type { StoredName } from '../people/display-name';
import type { HoldingPartner } from '../people/identity-card';
import type { Gender } from '../people/gender';
import type { Job } from '../people/job';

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

/** `--MM-DD`; a small model often drops the dashes, which says the same. */
const YEARLESS_DAY = /^(?:--)?(\d{2}-\d{2})$/;

/** The day as written, or null when it is no day; `yearless` allows `--MM-DD` (or `MM-DD`), checked in a leap year. */
export function readDay(raw: string | null, yearless: boolean): string | null {
	const text = raw?.trim() ?? '';
	if (ISO_DAY.test(text)) return isRealCalendarDay(text) ? text : null;
	const bare = yearless ? YEARLESS_DAY.exec(text)?.[1] : undefined;
	return bare && isRealCalendarDay(`2000-${bare}`) ? `--${bare}` : null;
}

/** The oldest age read; beyond it the model misread something. */
const MAX_AGE = 150;

/** A birthday's day, an age with it dating the year, or the birth year of an age alone; a full day wins over an age, a day later than today loses its year. */
export function readBirthday(rawDay: string | null, rawAge: number | null, today: string) {
	const isAge = rawAge !== null && Number.isInteger(rawAge) && rawAge >= 0 && rawAge <= MAX_AGE;
	const age = isAge ? rawAge : null;
	const read = readDay(rawDay, true);
	const day = read && !read.startsWith('--') && read > today ? `--${read.slice(5)}` : read;
	if (day) {
		const dated = age !== null && day.startsWith('--') && birthdayFromAge(day, age, today);
		return { day: dated || day, age, birthYear: null };
	}
	const birthYear = age === null ? null : birthYearOfAge(age, today);
	return birthYear ? { day: null, age, birthYear } : null;
}

/** What is on record of the person, as the member sees it. */
export interface RecordedFacts {
	/** The birthday the person page shows: `YYYY-MM-DD` or `--MM-DD`. */
	birthday: string | null;
	/** An estimated birth year, held only while no day is on record. */
	birthYear: string | null;
	school: string | null;
}

/** A way to reach a person, as it stands on record. */
export interface RecordedField {
	id: string;
	kind: ContactFieldKind;
	label: string | null;
	value: string;
	/** Learnt from a save that found it, which does not tell its field: known, but not to be changed. */
	unnamed?: boolean;
}

/** An address a person shares, with the names of those the member may see living there. */
export interface RecordedHome {
	id: string;
	label: string | null;
	value: string;
	livesWith: string[];
}

/** What a change to the person itself is compared with (docs/dev/02 §2.28.11), as the member sees it. */
export interface RecordedPerson extends StoredName, Job {
	formerName: string | null;
	description: string | null;
	gender: Gender | null;
	deceased: boolean;
	deathDay: string | null;
	archived: boolean;
	/** `YYYY-MM-DD` or `--MM-DD`. */
	birthday: string | null;
	fields: RecordedField[];
	homes: RecordedHome[];
	/** The partnership a death would end, among the ties the member sees. */
	partner: HoldingPartner | null;
}

/** What is known of somebody nobody picked yet. */
export const NOBODY: RecordedPerson = {
	displayName: '',
	firstName: null,
	lastName: null,
	nickname: null,
	formerName: null,
	description: null,
	gender: null,
	jobTitle: null,
	company: null,
	deceased: false,
	deathDay: null,
	archived: false,
	birthday: null,
	fields: [],
	homes: [],
	partner: null
};

/** What a change set compares an archived person with. */
export const ARCHIVED = 'archived';

/** The parts of a name and of a job a change is compared by, in this order. */
export const NAME_PARTS = ['firstName', 'lastName', 'nickname', 'formerName'] as const;
export const JOB_PARTS = ['jobTitle', 'company'] as const;

/** Several values compared as one text, a line each; null when none is there. */
export const joinedValues = (values: readonly (string | null)[]): string | null =>
	values.some((value) => value) ? values.map((value) => value ?? '').join('\n') : null;

/** A death whose day is not on record, as a text to compare. */
export const DECEASED = 'deceased';

/** What a death reads as when compared: null while alive, else the day, or that it is not known. */
export const deathValue = (person: Pick<RecordedPerson, 'deceased' | 'deathDay'>): string | null =>
	person.deceased ? (person.deathDay ?? DECEASED) : null;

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
