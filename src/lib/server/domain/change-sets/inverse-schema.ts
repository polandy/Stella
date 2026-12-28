import * as v from 'valibot';
import type { CommandType } from '../../../commands/commands';
import { IMPORTANT_DATE_KINDS } from '../../../dates/kinds';
import { CHANGE_TYPES, ChangeSchema, Field, nullableText, Row, Times } from './change-inverses';
import { RELATED_CHANGES, RELATED_TYPES } from './link-inverses';
import { MADE_TYPES, MadeSchema } from './made-inverses';
import { OWN_TYPES, OwnChangeSchema } from './own-inverses';
import { RECORD_TYPES, RecordChangeSchema } from './record-inverses';

// The stored shape of what takes a change set back.

export const INVERTIBLE_TYPES = [
	'note.add',
	'gift.add',
	'todo.add',
	'date.add',
	'plan.add',
	'contact.birthEstimate',
	'field.add',
	'contact.add',
	...CHANGE_TYPES,
	...RELATED_TYPES,
	...RECORD_TYPES,
	...MADE_TYPES,
	...OWN_TYPES
] as const satisfies readonly CommandType[];
export type InvertibleType = (typeof INVERTIBLE_TYPES)[number];

const Birth = v.object({
	birthDate: nullableText,
	birthDatePrecision: v.picklist(['full', 'month_day', 'year', 'age']),
	// Absent in a step stored before ADR-152, when no estimate stood beside a day.
	birthYearEstimate: v.optional(nullableText, null),
	updatedAt: v.number()
});
const InverseSchema = v.object({
	type: v.picklist(INVERTIBLE_TYPES),
	contactId: v.string(),
	recordId: v.string(),
	title: v.string(),
	/** The record as the set left it, as JSON text: anything else on undo is a change since. */
	written: v.string(),
	/** The rows it replaced, whole. */
	dates: v.array(
		v.object({
			...Row,
			...Times,
			kind: v.picklist(IMPORTANT_DATE_KINDS),
			date: v.string(),
			recursYearly: v.boolean(),
			remind: v.boolean()
		})
	),
	fields: v.array(Field),
	/** The person's birth value on both sides; null when the item left it alone. */
	birth: v.nullable(v.object({ before: Birth, after: Birth })),
	/** Set for a change of a value; a set stored before there were any has none. */
	change: v.optional(v.nullable(ChangeSchema), null),
	/** Set for a change to a link, a circle or a tag. */
	related: v.optional(v.nullable(v.variant('of', RELATED_CHANGES)), null),
	/** Set for a record marked done or removed. */
	record: v.optional(v.nullable(RecordChangeSchema), null),
	/** Set for a log entry, a present for the stock and the gifts of a group or a piece. */
	made: v.optional(v.nullable(MadeSchema), null),
	/** Set for an own moment or note, a description, a gender and the circle commands. */
	own: v.optional(v.nullable(OwnChangeSchema), null),
	/** On a `contact.add`: what the set's items called the person. */
	as: v.optional(v.string())
});

/** What takes one item back, as `change_set.inverse` lists them. */
export type Inverse = v.InferOutput<typeof InverseSchema>;

/** `change_set.inverse` read back; throws when it is not what `writeWithInverse` made. */
export const readInverses = (stored: unknown): Inverse[] => v.parse(v.array(InverseSchema), stored);
