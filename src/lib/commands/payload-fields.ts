import * as v from 'valibot';
import { SENT_IMMICH_LIMIT } from '../immich/library-pick';

/** A ULID, the id format Stella uses everywhere (docs/dev/03 §3.1), made on the device too. */
export const CommandIdSchema = v.pipe(v.string(), v.regex(/^[0-9A-HJKMNP-TV-Z]{26}$/));

/** The command whose entry this one takes the place of: an edit made on the device after Stella had the first version (docs/dev/02 §2.18.2). */
export const replaces = v.optional(CommandIdSchema);

/** An ISO calendar day. */
export const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Who may see what a command adds; shared unless the member said otherwise. */
export const visibility = v.optional(v.picklist(['shared', 'private']), 'shared');

/** An id or a code the form wrote: anything but empty. */
export const nonEmpty = v.pipe(v.string(), v.minLength(1));

/** Text that must say something: trimmed, and refused when nothing is left. */
export const requiredText = v.pipe(v.string(), v.trim(), v.minLength(1));

const textOrNull = v.nullable(
	v.pipe(
		v.string(),
		v.trim(),
		v.transform((text) => text || null)
	)
);

/** An optional text field: trimmed, and empty meaning absent. */
export const optionalText = v.optional(textOrNull, null);

/** A text field an older page does not know: left out it stays out, so the edit keeps what is stored; empty is null. */
export const textIfSent = v.optional(textOrNull);

/** Immich photos a new entry refers to, as the picker's signed tokens (docs/dev/04 ADR-132). */
export const immichTokens = v.optional(
	v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.maxLength(SENT_IMMICH_LIMIT))
);
