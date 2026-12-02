// One list the domain, the phone command vocabulary and the form all check against (docs/dev/02 §2.3).

/** Every kind a contact field can have. */
export const CONTACT_FIELD_KINDS = [
	'phone',
	'email',
	'address',
	'url',
	'social',
	'date',
	'custom'
] as const;

/** One of `CONTACT_FIELD_KINDS`. */
export type ContactFieldKind = (typeof CONTACT_FIELD_KINDS)[number];

/** Whether `value` — a form field, say — is one of `CONTACT_FIELD_KINDS`. */
export function isContactFieldKind(value: string): value is ContactFieldKind {
	return (CONTACT_FIELD_KINDS as readonly string[]).includes(value);
}
