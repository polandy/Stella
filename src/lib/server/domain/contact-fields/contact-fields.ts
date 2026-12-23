import {
	CONTACT_FIELD_KINDS,
	SINGLE_FIELD_KINDS,
	type ContactFieldKind
} from '../../../people/contact-fields';
import type { Viewer } from '../../access/visibility';
import type { Clock } from '../../clock';
import type { IdGenerator } from '../../id';
import type { ContactLookup } from '../contacts/contacts';
import { ContactGoneError } from '../contacts/require-visible';
import { phrase, type Phrase } from '../../../i18n/phrase';
import { TranslatableError } from '../../../i18n/translatable';

// Fields have no visibility of their own: they inherit the contact's through the adapter's scoped reads (docs/dev/02 §2.3).

/** A clickable link for a field, or null when the kind has no natural action. */
export function fieldHref(kind: ContactFieldKind, value: string): string | null {
	const trimmed = value.trim();
	switch (kind) {
		case 'phone':
			return `tel:${trimmed.replace(/[^+\d]/g, '')}`;
		case 'email':
			return `mailto:${trimmed}`;
		case 'url':
			return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
		default:
			return null;
	}
}

export interface NewContactField {
	id: string;
	contactId: string;
	kind: ContactFieldKind;
	label: string | null;
	value: string;
	meta: string | null;
	sortOrder: number;
	createdAt: number;
	updatedAt: number;
}

export interface ContactField extends NewContactField {}

export interface ContactFieldRepository {
	/** Stores a field; with `replacesKind`, removes the contact's other fields of its kind in the same transaction. */
	insert(field: NewContactField, options?: { replacesKind?: boolean }): Promise<void>;
	listForContactVisibleTo(viewer: Viewer, contactId: string): Promise<ContactField[]>;
	/** Remove a field, scoped to its contact (`removeContactField` checked it is visible). */
	remove(contactId: string, fieldId: string): Promise<void>;
	/** Rewrite a field's label and value, scoped to its contact (the caller checked it is visible). */
	update(
		contactId: string,
		fieldId: string,
		change: { label: string | null; value: string; updatedAt: number }
	): Promise<void>;
}

export interface ContactFieldDeps {
	fields: ContactFieldRepository;
	contacts: ContactLookup;
	ids: IdGenerator;
	clock: Clock;
}

export interface AddContactFieldInput {
	contactId: string;
	kind: ContactFieldKind;
	label?: string | null;
	value: string;
	meta?: string | null;
	sortOrder?: number;
}

/** A field could not be stored as entered; the phrase names what is missing. */
export class InvalidContactFieldError extends TranslatableError {
	constructor(message: Phrase) {
		super(message, 'InvalidContactFieldError');
	}
}

const orNull = (value?: string | null): string | null => {
	const trimmed = (value ?? '').trim();
	return trimmed.length > 0 ? trimmed : null;
};

/** Add a contact field. The caller must have verified the contact is visible. */
export async function addContactField(
	deps: ContactFieldDeps,
	input: AddContactFieldInput
): Promise<string> {
	if (!CONTACT_FIELD_KINDS.includes(input.kind)) {
		throw new InvalidContactFieldError(phrase('errors.field.needKindAndValue'));
	}
	const value = input.value.trim();
	if (value.length === 0) throw new InvalidContactFieldError(phrase('errors.field.needValue'));

	const now = deps.clock.now();
	const id = deps.ids.next();
	await deps.fields.insert(
		{
			id,
			contactId: input.contactId,
			kind: input.kind,
			label: orNull(input.label),
			value,
			meta: orNull(input.meta),
			sortOrder: input.sortOrder ?? 0,
			createdAt: now,
			updatedAt: now
		},
		{ replacesKind: SINGLE_FIELD_KINDS.includes(input.kind) }
	);
	return id;
}

/** The field being rewritten is not (any longer) one this person has. */
export class ContactFieldGoneError extends TranslatableError {
	constructor() {
		super(phrase('errors.field.gone'), 'ContactFieldGoneError');
	}
}

/** Rewrite a field's value and label, one left out kept; the kind stays, and an empty value is refused since taking a field off is removing it. An unseen person is refused with `ContactGoneError`, a field gone meanwhile with `ContactFieldGoneError`. */
export async function editContactField(
	deps: Pick<ContactFieldDeps, 'fields' | 'contacts' | 'clock'>,
	viewer: Viewer,
	input: { contactId: string; fieldId: string; label?: string | null | undefined; value: string }
): Promise<void> {
	const value = input.value.trim();
	if (value.length === 0) throw new InvalidContactFieldError(phrase('errors.field.needValue'));
	if (!(await deps.contacts.findByIdVisibleTo(viewer, input.contactId))) {
		throw new ContactGoneError();
	}
	const fields = await deps.fields.listForContactVisibleTo(viewer, input.contactId);
	const field = fields.find(({ id }) => id === input.fieldId);
	if (!field) throw new ContactFieldGoneError();
	await deps.fields.update(input.contactId, input.fieldId, {
		label: input.label === undefined ? field.label : orNull(input.label),
		value,
		updatedAt: deps.clock.now()
	});
}

/** Anyone who sees the person may remove a field (docs/dev/03 §3.7); an unseen person throws `ContactGoneError`, a field already gone is no error, so a second tap changes nothing. */
export async function removeContactField(
	deps: Pick<ContactFieldDeps, 'fields' | 'contacts'>,
	viewer: Viewer,
	input: { contactId: string; fieldId: string }
): Promise<void> {
	if (!(await deps.contacts.findByIdVisibleTo(viewer, input.contactId))) {
		throw new ContactGoneError();
	}
	await deps.fields.remove(input.contactId, input.fieldId);
}

/** List the fields of a contact the viewer may see. */
export async function listContactFields(
	deps: Pick<ContactFieldDeps, 'fields'>,
	viewer: Viewer,
	contactId: string
): Promise<ContactField[]> {
	return deps.fields.listForContactVisibleTo(viewer, contactId);
}
