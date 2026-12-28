// Pure so the domain, the phone's command vocabulary and the form check one list (docs/dev/02 §2.13).

/** Every kind an important date can have. */
export const IMPORTANT_DATE_KINDS = ['birthday', 'anniversary', 'custom'] as const;

/** One of `IMPORTANT_DATE_KINDS`. */
export type ImportantDateKind = (typeof IMPORTANT_DATE_KINDS)[number];

/** Whether `value` — a form field, say — is one of `IMPORTANT_DATE_KINDS`. */
export function isImportantDateKind(value: string): value is ImportantDateKind {
	return (IMPORTANT_DATE_KINDS as readonly string[]).includes(value);
}

/** The kinds an `important_date` row holds; a birthday lives in the profile alone (ADR-152). */
export const STORED_DATE_KINDS = ['anniversary', 'custom'] as const;

/** One of `STORED_DATE_KINDS`. */
export type StoredDateKind = (typeof STORED_DATE_KINDS)[number];
