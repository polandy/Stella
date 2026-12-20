// One list the domain, the phone command vocabulary and the form all check against (docs/dev/02 §2.3).

/** Every kind a contact field can have. */
export const CONTACT_FIELD_KINDS = [
	'phone',
	'email',
	'address',
	'url',
	'social',
	'date',
	'school',
	'custom'
] as const;

/** Kinds a person has one of: a new one replaces the field there (the school stage, docs/dev/02 §2.3). */
export const SINGLE_FIELD_KINDS: readonly ContactFieldKind[] = ['school'];

/** The kinds a new field may take: a kind a person has one of is offered only while they have none, the one there being edited in place. */
export function addableFieldKinds(fields: readonly { kind: string }[]): ContactFieldKind[] {
	return CONTACT_FIELD_KINDS.filter(
		(kind) => !SINGLE_FIELD_KINDS.includes(kind) || !fields.some((field) => field.kind === kind)
	);
}

/** One of `CONTACT_FIELD_KINDS`. */
export type ContactFieldKind = (typeof CONTACT_FIELD_KINDS)[number];

/** Whether `value` — a form field, say — is one of `CONTACT_FIELD_KINDS`. */
export function isContactFieldKind(value: string): value is ContactFieldKind {
	return (CONTACT_FIELD_KINDS as readonly string[]).includes(value);
}
