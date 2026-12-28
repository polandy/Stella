import { TranslatableError } from '../../../i18n/translatable';
import { phrase, type Phrase } from '../../../i18n/phrase';
import { DATE_SHAPE, isRealCalendarDay } from '../../../dates/calendar';
import type { CommandPayloads } from '../../../commands/commands';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import { checkBirthEstimate } from './birth-year';
import type { Contact, ContactLookup } from './contacts';
import { ContactGoneError } from './require-visible';

// The birthday has one home, the profile (docs/dev/02 §2.13.2, ADR-152): set, changed, muted and removed here alone.

/** The profile's birthday columns as stored. */
export interface StoredBirthday {
	birthDate: string | null;
	birthDatePrecision: 'full' | 'month_day' | 'year';
	birthYearEstimate: string | null;
	birthdayMuted: boolean;
}

/** The columns a birthday write is checked against. */
export type BirthColumns = Pick<StoredBirthday, 'birthDate' | 'birthYearEstimate'>;

/** Writes the birthday columns together. */
export interface BirthdayStore {
	/** Writes only while the person still holds `expected`, in one transaction: `gone` when the viewer does not see them, `changed` when another write came first. */
	writeBirthday(
		viewer: Viewer,
		contactId: string,
		birthday: StoredBirthday,
		updatedAt: number,
		expected: BirthColumns
	): Promise<'written' | 'gone' | 'changed'>;
}

export interface BirthdayDeps {
	contacts: ContactLookup;
	birthdays: BirthdayStore;
	clock: Clock;
}

/** Thrown for a day that is none, and for a switch asked of a person without a birthday day. */
export class InvalidBirthdayError extends TranslatableError {
	constructor(message: Phrase) {
		super(message, 'InvalidBirthdayError');
	}
}

/** Thrown when the birthday is no longer the one the form opened with: nothing is written. */
export class BirthdayChangedError extends TranslatableError {
	constructor() {
		super(phrase('errors.date.birthdayChanged'), 'BirthdayChangedError');
	}
}

export type SetBirthdayInput = CommandPayloads['contact.setBirthday'];

/** The profile's birthday as stored: an estimate alone reads as precision `age` on a contact, but is no date. */
export function storedBirthdayOf(
	contact: Pick<Contact, 'birthDate' | 'birthDatePrecision' | 'birthYearEstimate' | 'birthdayMuted'>
): StoredBirthday {
	const { birthDatePrecision: precision } = contact;
	const alone = precision === 'age';
	return {
		birthDate: alone ? null : contact.birthDate,
		birthDatePrecision: precision === 'age' ? 'full' : precision,
		birthYearEstimate: contact.birthYearEstimate,
		birthdayMuted: contact.birthdayMuted
	};
}

const namesADay = (birthday: StoredBirthday) =>
	birthday.birthDate !== null && birthday.birthDatePrecision !== 'year';

/** The birthday as the dates line shows it, which a form sends back as `was`: a day, and an estimate or a year alone. */
export function birthdayAsShown(stored: StoredBirthday): {
	date: string | null;
	estimate: string | null;
} {
	if (namesADay(stored)) return { date: stored.birthDate, estimate: stored.birthYearEstimate };
	return { date: null, estimate: stored.birthDate ?? stored.birthYearEstimate };
}

/** What the profile holds after `input`, from what it holds now; pure. */
export function birthdayAfter(now: StoredBirthday, input: SetBirthdayInput): StoredBirthday {
	if (input.date === null) {
		return {
			birthDate: null,
			birthDatePrecision: 'full',
			birthYearEstimate: input.estimate ?? null,
			birthdayMuted: false
		};
	}
	if (input.date === undefined) {
		if (input.muted === undefined) return now;
		if (!namesADay(now)) throw new InvalidBirthdayError(phrase('errors.date.noBirthday'));
		return { ...now, birthdayMuted: input.muted };
	}
	const date = input.date.trim();
	if (!DATE_SHAPE.test(date)) throw new InvalidBirthdayError(phrase('errors.date.format'));
	if (!isRealCalendarDay(date)) {
		throw new InvalidBirthdayError(phrase('errors.date.noSuchDay', { day: date }));
	}
	const yearless = date.startsWith('--');
	return {
		birthDate: date,
		birthDatePrecision: yearless ? 'month_day' : 'full',
		// An estimate may stand beside a day without a year only (docs/dev/03 §3.4).
		birthYearEstimate: yearless
			? input.estimate === undefined
				? now.birthYearEstimate
				: input.estimate
			: null,
		birthdayMuted: input.muted ?? (namesADay(now) && now.birthdayMuted)
	};
}

/** Sets, changes, mutes or removes a person's birthday; anyone who sees the person may, as it is a household fact. */
export async function setBirthday(
	deps: BirthdayDeps,
	viewer: Viewer,
	input: SetBirthdayInput
): Promise<{ contactId: string }> {
	const contact = await deps.contacts.findByIdVisibleTo(viewer, input.contactId);
	if (!contact) throw new ContactGoneError();
	const stored = storedBirthdayOf(contact);
	const { was, ...change } = input;
	if (was) {
		const shown = birthdayAsShown(stored);
		if (shown.date !== was.date || shown.estimate !== was.estimate)
			throw new BirthdayChangedError();
		// The birthday it opened with, sent back unchanged, is no write.
		if (
			change.muted === undefined &&
			change.date === was.date &&
			change.estimate === was.estimate
		) {
			return { contactId: input.contactId };
		}
	} else if (change.date === null && change.estimate && namesADay(stored)) {
		throw new InvalidBirthdayError(phrase('errors.date.birthDayOnRecord'));
	}
	if (change.estimate) checkBirthEstimate(change.estimate, deps.clock.now());
	const next = birthdayAfter(stored, change);
	const expected = { birthDate: stored.birthDate, birthYearEstimate: stored.birthYearEstimate };
	const outcome = await deps.birthdays.writeBirthday(
		viewer,
		input.contactId,
		next,
		deps.clock.now(),
		expected
	);
	if (outcome === 'gone') throw new ContactGoneError();
	if (outcome === 'changed') throw new BirthdayChangedError();
	return { contactId: input.contactId };
}

/** A birthday sent as `date.add`, by a device that kept it offline or an older proposal, as the command it now is. */
export function asSetBirthday(
	payload: CommandPayloads['date.add']
): CommandPayloads['contact.setBirthday'] | null {
	if (payload.kind !== 'birthday') return null;
	const muted = !payload.remind || !payload.recursYearly;
	return { contactId: payload.contactId, date: payload.date, ...(muted && { muted }) };
}
