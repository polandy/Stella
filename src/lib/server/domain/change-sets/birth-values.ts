import type { Viewer } from '../../access/visibility';
import type { ContactFieldRepository } from '../contact-fields/contact-fields';
import type { Contact, ContactLookup } from '../contacts/contacts';
import type { ImportantDateRepository } from '../dates/important-dates';

// The values of a person an added record can replace (docs/dev/02 §2.28.5): read before and after, to be put back.

/** A person's birth columns, with the time they were written; the estimate too, which may stand beside a day without a year (ADR-152). */
export type BirthValue = Pick<
	Contact,
	'birthDate' | 'birthDatePrecision' | 'birthYearEstimate' | 'updatedAt'
>;

/** Puts a birth value back whole: `setBirthYear` writes every year as an estimate. */
export interface BirthValueStore {
	/** Writes nothing on a person the viewer does not see. */
	putBack(viewer: Viewer, contactId: string, value: BirthValue): Promise<void>;
}

interface ReplaceableStores {
	contacts: ContactLookup;
	dates: ImportantDateRepository;
	fields: ContactFieldRepository;
}

export async function birthOf(stores: ReplaceableStores, viewer: Viewer, contactId: string) {
	const contact = await stores.contacts.findByIdVisibleTo(viewer, contactId);
	if (!contact) return null;
	const { birthDate, birthDatePrecision, birthYearEstimate, updatedAt } = contact;
	return { birthDate, birthDatePrecision, birthYearEstimate, updatedAt };
}

/** Everything on the person a command of a set can replace. */
export async function replaceable(stores: ReplaceableStores, viewer: Viewer, contactId: string) {
	return {
		dates: await stores.dates.listForContactVisibleTo(viewer, contactId),
		fields: await stores.fields.listForContactVisibleTo(viewer, contactId),
		birth: await birthOf(stores, viewer, contactId)
	};
}

export const goneFrom = <R extends { id: string }>(before: R[], after: R[]): R[] =>
	before.filter((row) => !after.some(({ id }) => id === row.id));

/** Elsewhere the estimate is the date itself (`age`) or there is none, and a step stored before ADR-152 does not carry it. */
const estimateBesideDay = (value: BirthValue | null) =>
	value?.birthDatePrecision === 'month_day' ? value.birthYearEstimate : null;

export const sameBirth = (a: BirthValue | null, b: BirthValue | null): boolean =>
	a?.birthDate === b?.birthDate &&
	a?.birthDatePrecision === b?.birthDatePrecision &&
	estimateBesideDay(a) === estimateBesideDay(b);
