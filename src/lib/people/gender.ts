// One of three or none (docs/dev/02 §2.2); only female and male gender relatives' wording.

/** The genders Stella records, in the order the chips show them. */
export const GENDERS = ['female', 'male', 'diverse'] as const;

export type Gender = (typeof GENDERS)[number];

export function isGender(value: unknown): value is Gender {
	return typeof value === 'string' && (GENDERS as readonly string[]).includes(value);
}

/** Anything else, e.g. old free text, reads as not on record. */
export function readGender(stored: string | null): Gender | null {
	const normalised = (stored ?? '').trim().toLowerCase();
	return isGender(normalised) ? normalised : null;
}
