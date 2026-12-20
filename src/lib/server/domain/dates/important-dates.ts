import { TranslatableError } from '../../../i18n/translatable';
import { phrase, type Phrase } from '../../../i18n/phrase';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { ContactLookup } from '../contacts/contacts';
import { ContactGoneError } from '../contacts/require-visible';
import { DATE_SHAPE, isRealCalendarDay } from '../../../dates/calendar';
import { namesADay, partialDateOfDay } from '../../../dates/partial-date';
import { IMPORTANT_DATE_KINDS, type ImportantDateKind } from '../../../dates/kinds';
import type { UpcomingSource } from './upcoming';

// Dates inherit their contact's visibility through the adapter's scoped reads; birthdays are usually derived from `contact.birth_date`, and an explicit row overrides or mutes one (docs/dev/02 §2.13).

export interface NewImportantDate {
	id: string;
	contactId: string;
	kind: ImportantDateKind;
	label: string | null;
	/** ISO `YYYY-MM-DD`, or `--MM-DD` when the year is unknown. */
	date: string;
	recursYearly: boolean;
	remind: boolean;
	createdAt: number;
	updatedAt: number;
}

export interface ImportantDate extends NewImportantDate {}

export interface ImportantDateRepository {
	/** Stores a date; with `replacesBirthYear`, clears the contact's birth year alone in the same transaction (a birthday with its year supersedes an estimate, docs/dev/02 §2.13.1); with `replacesBirthday`, removes the contact's other birthday rows, the new one staying muted when one of them was. */
	insert(
		date: NewImportantDate,
		options?: { replacesBirthYear?: boolean; replacesBirthday?: boolean }
	): Promise<void>;
	listForContactVisibleTo(viewer: Viewer, contactId: string): Promise<ImportantDate[]>;
	/** Switches a date's remind on or off, scoped to its contact; false when no such date exists. */
	setRemind(
		contactId: string,
		dateId: string,
		remind: boolean,
		updatedAt: number
	): Promise<boolean>;
	/** Remove a date, scoped to its contact (`removeImportantDate` checked it is visible). */
	remove(contactId: string, dateId: string): Promise<void>;
	/** Every date the viewer may see, explicit rows and derived birthdays alike. */
	listSourcesVisibleTo(viewer: Viewer): Promise<UpcomingSource[]>;
	/** Every estimated birth year the viewer may see: no day, so never among the sources. */
	listBirthEstimatesVisibleTo(
		viewer: Viewer
	): Promise<{ contactId: string; year: string; isDeceased: boolean }[]>;
	/** Writes the contact's estimated birth year, or clears a birth year alone with null, only while its birth date names no day; false when the viewer does not see the contact or a day is on record. */
	setBirthYear(
		viewer: Viewer,
		contactId: string,
		year: string | null,
		updatedAt: number
	): Promise<boolean>;
}

export interface ImportantDateDeps {
	dates: ImportantDateRepository;
	contacts: ContactLookup;
	ids: IdGenerator;
	clock: Clock;
}

export interface AddImportantDateInput {
	contactId: string;
	kind: ImportantDateKind;
	label?: string | null;
	date: string;
	recursYearly?: boolean;
	remind?: boolean;
}

/** Thrown when a date is malformed or its kind is unknown. */
export class InvalidImportantDateError extends TranslatableError {
	constructor(message: Phrase) {
		super(message, 'InvalidImportantDateError');
	}
}

const orNull = (value?: string | null): string | null => {
	const trimmed = (value ?? '').trim();
	return trimmed.length > 0 ? trimmed : null;
};

/** Adds an important date; the caller must have verified the contact is visible, and a `custom` date needs a label, or it would show as an unnamed reminder. */
export async function addImportantDate(
	deps: ImportantDateDeps,
	input: AddImportantDateInput
): Promise<string> {
	if (!IMPORTANT_DATE_KINDS.includes(input.kind)) {
		throw new InvalidImportantDateError(phrase('errors.date.unknownKind', { kind: input.kind }));
	}
	const date = input.date.trim();
	if (!DATE_SHAPE.test(date)) {
		throw new InvalidImportantDateError(phrase('errors.date.format'));
	}
	if (!isRealCalendarDay(date)) {
		throw new InvalidImportantDateError(phrase('errors.date.noSuchDay', { day: date }));
	}
	const label = orNull(input.label);
	if (input.kind === 'custom' && label === null) {
		throw new InvalidImportantDateError(phrase('errors.date.needsLabel'));
	}

	const now = deps.clock.now();
	const id = deps.ids.next();
	const replacesBirthYear =
		input.kind === 'birthday' && partialDateOfDay(date)?.precision === 'full';
	// A person has one birthday (docs/dev/02 §2.13.2): a new one replaces the row there.
	const replacesBirthday = input.kind === 'birthday';
	await deps.dates.insert(
		{
			id,
			contactId: input.contactId,
			kind: input.kind,
			label,
			date,
			recursYearly: input.recursYearly ?? true,
			remind: input.remind ?? true,
			createdAt: now,
			updatedAt: now
		},
		{ replacesBirthYear, replacesBirthday }
	);
	return id;
}

/** List the important dates of a contact the viewer may see. */
export async function listImportantDates(
	deps: Pick<ImportantDateDeps, 'dates'>,
	viewer: Viewer,
	contactId: string
): Promise<ImportantDate[]> {
	return deps.dates.listForContactVisibleTo(viewer, contactId);
}

/** Whether these explicit dates take over the derived birthday (docs/dev/02 §2.13.2); the person page and `upcomingDates` share this one rule. */
export function overridesDerivedBirthday(dates: readonly Pick<ImportantDate, 'kind'>[]): boolean {
	return dates.some((d) => d.kind === 'birthday');
}

/** Removes an important date: anyone who sees the person may, as a date is a household fact (docs/dev/03 §3.7); an unseen person is refused with `ContactGoneError`, a date already gone is no error. */
export async function removeImportantDate(
	deps: Pick<ImportantDateDeps, 'dates' | 'contacts'>,
	viewer: Viewer,
	input: { contactId: string; dateId: string }
): Promise<void> {
	if (!(await deps.contacts.findByIdVisibleTo(viewer, input.contactId))) {
		throw new ContactGoneError();
	}
	await deps.dates.remove(input.contactId, input.dateId);
}

/** Mutes or unmutes a date for the household: an explicit date flips its `remind`; a derived birthday (`dateId` null) is muted by an explicit birthday row that does not remind, which unmuting switches back on (docs/dev/02 §2.13.2). */
export async function setDateReminding(
	deps: ImportantDateDeps,
	viewer: Viewer,
	input: { contactId: string; dateId: string | null; remind: boolean }
): Promise<void> {
	const contact = await deps.contacts.findByIdVisibleTo(viewer, input.contactId);
	if (!contact) throw new ContactGoneError();
	const now = deps.clock.now();
	if (input.dateId !== null) {
		await deps.dates.setRemind(input.contactId, input.dateId, input.remind, now);
		return;
	}

	const rows = await deps.dates.listForContactVisibleTo(viewer, input.contactId);
	const row = rows.find((d) => d.kind === 'birthday');
	if (row) {
		await deps.dates.setRemind(input.contactId, row.id, input.remind, now);
		return;
	}
	// Without a row there is nothing to switch back on.
	if (input.remind) return;
	const day = contact.birthDate;
	if (!day || !namesADay(contact.birthDatePrecision)) {
		throw new InvalidImportantDateError(phrase('errors.date.noBirthday'));
	}
	await deps.dates.insert({
		id: deps.ids.next(),
		contactId: input.contactId,
		kind: 'birthday',
		label: null,
		date: day,
		recursYearly: true,
		remind: false,
		createdAt: now,
		updatedAt: now
	});
}
