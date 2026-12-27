import type { Viewer } from '../../access/visibility';
import type { RecordedFacts, RecordedPerson } from '../../../assistant/person-facts';
import { namesADay } from '../../../dates/partial-date';
import { holdingPartner } from '../../../people/identity-card';
import type { ContactFieldRepository } from '../contact-fields/contact-fields';
import { getContact, type ContactLookupDeps } from '../contacts/contacts';
import type { ImportantDateRepository } from '../dates/important-dates';
import type { HomeReads } from '../homes/homes';
import type { RelationshipTieReads } from '../relationships/relationships';

/** What is on record of a person, as the member may read it. */
export interface PersonFactReads {
	recordedFacts(viewer: Viewer, contactId: string): Promise<RecordedFacts>;
	/** Name, job, death and every way to reach them; null for a person the member does not see. */
	recordedPerson(viewer: Viewer, contactId: string): Promise<RecordedPerson | null>;
}

export interface PersonFactReadDeps {
	contacts: ContactLookupDeps;
	dates: Pick<ImportantDateRepository, 'listForContactVisibleTo'>;
	fields: Pick<ContactFieldRepository, 'listForContactVisibleTo'>;
	homeReads: Pick<HomeReads, 'listForContactVisibleTo'>;
	ties: Pick<RelationshipTieReads, 'listForContactVisibleTo'>;
}

/** The birthday the person page shows (an explicit row over the derived one), the estimate, and the school field. */
export function createPersonFactReads(deps: PersonFactReadDeps): PersonFactReads {
	return {
		async recordedFacts(viewer, contactId) {
			const [contact, dates, fields] = await Promise.all([
				getContact(deps.contacts, viewer, contactId),
				deps.dates.listForContactVisibleTo(viewer, contactId),
				deps.fields.listForContactVisibleTo(viewer, contactId)
			]);
			const born = contact?.birthDate ?? null;
			const day = born !== null && namesADay(contact!.birthDatePrecision);
			return {
				birthday: dates.find((date) => date.kind === 'birthday')?.date ?? (day ? born : null),
				birthYear: born !== null && !day ? born : null,
				school: fields.find((field) => field.kind === 'school')?.value ?? null
			};
		},
		async recordedPerson(viewer, contactId) {
			const contact = await getContact(deps.contacts, viewer, contactId);
			if (contact === null) return null;
			const [facts, fields, homes, ties] = await Promise.all([
				this.recordedFacts(viewer, contactId),
				deps.fields.listForContactVisibleTo(viewer, contactId),
				deps.homeReads.listForContactVisibleTo(viewer, contactId),
				deps.ties.listForContactVisibleTo(viewer, contactId)
			]);
			const { displayName, firstName, lastName, nickname, formerName, jobTitle, company } = contact;
			const { description, gender } = contact;
			return {
				...{ displayName, firstName, lastName, nickname, formerName, jobTitle, company },
				...{ description, gender },
				deceased: contact.isDeceased,
				deathDay: contact.deathDate,
				archived: contact.archivedAt !== null,
				birthday: facts.birthday,
				fields: fields.map(({ id, kind, label, value }) => ({ id, kind, label, value })),
				homes: homes.map(({ livesWith, ...home }) => ({
					...home,
					livesWith: livesWith.map((mate) => mate.displayName)
				})),
				partner: holdingPartner(ties)
			};
		}
	};
}
