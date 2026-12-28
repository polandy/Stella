import { TranslatableError } from '../../../i18n/translatable';
import { phrase } from '../../../i18n/phrase';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { ContactLookup } from '../contacts/contacts';
import { checkBirthEstimate } from '../contacts/birth-year';
import { ContactGoneError } from '../contacts/require-visible';
import type { ImportantDateRepository } from './important-dates';

/** Thrown when the profile already holds a full birthday: an estimate never replaces it. */
export class BirthDayOnRecordError extends TranslatableError {
	constructor() {
		super(phrase('errors.date.birthDayOnRecord'), 'BirthDayOnRecordError');
	}
}

export interface BirthEstimateDeps {
	dates: Pick<ImportantDateRepository, 'setBirthYear'>;
	contacts: ContactLookup;
	clock: Clock;
}

/** Keeps `year` as the estimated birth year, replacing an earlier estimate and standing beside a day without a year, or removes it (with a year alone) with `null`; a full birthday is never overwritten (docs/dev/03 §3.4). */
export async function setBirthEstimate(
	deps: BirthEstimateDeps,
	viewer: Viewer,
	input: { contactId: string; year: string | null }
): Promise<void> {
	const now = deps.clock.now();
	if (input.year !== null) checkBirthEstimate(input.year, now);
	const contact = await deps.contacts.findByIdVisibleTo(viewer, input.contactId);
	if (!contact) throw new ContactGoneError();
	if (contact.birthDate !== null && contact.birthDatePrecision === 'full') {
		// A full day on record is already no estimate.
		if (input.year === null) return;
		throw new BirthDayOnRecordError();
	}
	if (!(await deps.dates.setBirthYear(viewer, input.contactId, input.year, now))) {
		throw new ContactGoneError();
	}
}
