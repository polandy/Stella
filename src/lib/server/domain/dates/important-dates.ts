import { TranslatableError } from '../../../i18n/translatable';
import { phrase, type Phrase } from '../../../i18n/phrase';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { ContactLookup } from '../contacts/contacts';
import { ContactGoneError } from '../contacts/require-visible';
import { DATE_SHAPE, isRealCalendarDay } from '../../../dates/calendar';
import { STORED_DATE_KINDS, type StoredDateKind } from '../../../dates/kinds';
import type { UpcomingSource } from './upcoming';

// Dates inherit their contact's visibility through the adapter's scoped reads; the birthday is the profile's alone (`contacts/birthday.ts`, ADR-152), so these are the other dates.

export interface NewImportantDate {
	id: string;
	contactId: string;
	kind: StoredDateKind;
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
	insert(date: NewImportantDate): Promise<void>;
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
	/** Every date the viewer may see: the rows, and each profile birthday that names a day. */
	listSourcesVisibleTo(viewer: Viewer): Promise<UpcomingSource[]>;
	/** Every estimated birth year the viewer may see: no day, so never among the sources. */
	listBirthEstimatesVisibleTo(
		viewer: Viewer
	): Promise<{ contactId: string; year: string; isDeceased: boolean }[]>;
	/** Writes the contact's estimated birth year, or clears it (with a birth year alone) with null, while no full day is on record; false when the viewer does not see the contact or a full day is on record. */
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
	kind: string;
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

const isStoredKind = (kind: string): kind is StoredDateKind =>
	STORED_DATE_KINDS.some((stored) => stored === kind);

/** Adds an important date other than the birthday, which the profile holds; the caller must have verified the contact is visible, and a `custom` date needs a label, or it would show as an unnamed reminder. */
export async function addImportantDate(
	deps: ImportantDateDeps,
	input: AddImportantDateInput
): Promise<string> {
	const { kind } = input;
	if (!isStoredKind(kind)) {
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
	if (kind === 'custom' && label === null) {
		throw new InvalidImportantDateError(phrase('errors.date.needsLabel'));
	}

	const now = deps.clock.now();
	const id = deps.ids.next();
	await deps.dates.insert({
		id,
		contactId: input.contactId,
		kind,
		label,
		date,
		recursYearly: input.recursYearly ?? true,
		remind: input.remind ?? true,
		createdAt: now,
		updatedAt: now
	});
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

/** Mutes or unmutes a date for the household by its `remind`; the birthday's switch is `setBirthday`'s (docs/dev/02 §2.13.2). */
export async function setDateReminding(
	deps: Pick<ImportantDateDeps, 'dates' | 'contacts' | 'clock'>,
	viewer: Viewer,
	input: { contactId: string; dateId: string; remind: boolean }
): Promise<void> {
	const contact = await deps.contacts.findByIdVisibleTo(viewer, input.contactId);
	if (!contact) throw new ContactGoneError();
	await deps.dates.setRemind(input.contactId, input.dateId, input.remind, deps.clock.now());
}
