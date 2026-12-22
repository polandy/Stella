import * as v from 'valibot';
import type { JsonCommand } from '../commands/commands';
import { ISO_DAY } from '../commands/payload-fields';
import { isRealCalendarDay } from '../dates/calendar';
import { IMPORTANT_DATE_KINDS } from '../dates/kinds';
import { GIFT_OCCASION_PRESETS, type GiftOccasionPreset } from '../gifts/gifts';
import { MAX_VALUE } from '../gifts/value';
import { MONTH_SHAPE } from '../when/when';
import { readBirthday, readDay, withSchoolYear } from './person-facts';
import { commandOf, ITEM_KINDS, type Item, type ItemKind } from './proposals';
import { ARGUMENTS_NOT_FITTING, type ToolCall } from './tools';
import { resolveWhen } from './when';

// A write tool's call read into the command the page sends for the same change (docs/dev/02 §2.28.10); the command still checks it all again.

// --- One item, for a client's call and for *Sort it out* alike (docs/dev/02 §2.28.2): one that does not read is refused, not guessed.

const nullableText = v.optional(v.nullable(v.string()), null);
const ItemShape = v.object({
	kind: v.picklist(ITEM_KINDS),
	// A title is one line, however the model breaks it.
	text: v.optional(
		v.pipe(
			v.string(),
			v.transform((text) => text.replace(/\s*[\r\n]\s*/g, ' ').trim())
		),
		''
	),
	day: nullableText,
	month: nullableText,
	when: nullableText,
	dateKind: v.optional(v.nullable(v.picklist(IMPORTANT_DATE_KINDS)), null),
	given: v.optional(v.nullable(v.boolean()), null),
	// An occasion outside the presets is no reason to drop the gift, only the occasion.
	occasion: nullableText,
	age: v.optional(v.nullable(v.number()), null)
});

function birthdayRow(base: Item, { day, age }: v.InferOutput<typeof ItemShape>, today: string) {
	const born = readBirthday(day, age, today);
	return born && { ...base, ...born };
}

const occasionOf = (raw: string | null): GiftOccasionPreset | null =>
	GIFT_OCCASION_PRESETS.find((preset) => preset === raw?.trim()) ?? null;

/** A gift given: on the day a client says, a coming one too, else today until its words are resolved. */
function giftOf(
	base: Item,
	{ given, day, when, occasion }: v.InferOutput<typeof ItemShape>,
	today: string
): Item {
	if (!given) return base;
	const words = when?.trim() || null;
	return {
		...base,
		given: true,
		day: readDay(day, false) ?? today,
		when: words,
		occasion: occasionOf(occasion) ?? resolveWhen(words, today, 'behind', null).occasion
	};
}

/** One item, or null when it does not make a proposal. */
export function readItem(raw: unknown, today: string): Item | null {
	const read = v.safeParse(ItemShape, raw);
	if (!read.success) return null;
	const item = read.output;
	// A birthday told as a date is the birthday's own kind.
	const kind = item.kind === 'date' && item.dateKind === 'birthday' ? 'birthday' : item.kind;
	if (!item.text && kind !== 'birthday') return null;
	const base: Item = {
		kind,
		text: kind === 'birthday' ? '' : item.text,
		day: null,
		month: null,
		when: null,
		dateKind: null,
		given: false,
		occasion: null,
		age: null,
		birthYear: null
	};
	switch (kind) {
		case 'gift':
			return giftOf(base, item, today);
		case 'date': {
			// A date is its day; without one there is nothing to save.
			const day = readDay(item.day, true);
			return day ? { ...base, day, dateKind: item.dateKind ?? 'custom' } : null;
		}
		case 'todo':
			return { ...base, day: readDay(item.day, false) };
		case 'plan': {
			const day = readDay(item.day, false);
			const month = item.month?.trim() ?? '';
			return { ...base, day, month: !day && MONTH_SHAPE.test(month) ? month : null };
		}
		case 'birthday':
			return birthdayRow(base, item, today);
		case 'school':
			return { ...base, text: withSchoolYear(item.text, today) };
		default:
			return base;
	}
}

/** What a written record is shared as: a client writes for the household, as the page does by default. */
export const WRITE_VISIBILITY = 'shared';

/** The command's envelope and the member's today (`YYYY-MM-DD`), which a day left null means. */
export interface WriteFrame {
	id: string;
	issuedAt: number;
	today: string;
}

/** The command a write call becomes, with the person it writes on, or why it becomes none. */
export type WriteCommand = { command: JsonCommand; personId: string } | { error: string };

const Text = v.pipe(v.string(), v.trim(), v.minLength(1));
/** A nullable argument a client may also leave out, which reads as null. */
const orNull = <T extends v.GenericSchema>(schema: T) => v.optional(v.nullable(schema), null);
/** `readItem` would quietly drop a day the calendar has not, and a client asked for that one. */
const Day = orNull(v.pipe(v.string(), v.regex(ISO_DAY), v.check(isRealCalendarDay)));
const Occasion = orNull(v.picklist(GIFT_OCCASION_PRESETS));
const person = { personId: Text };

const MomentArgs = v.object({ ...person, text: Text, day: Day });
const NoteArgs = v.object({ ...person, text: Text });
const GiftArgs = v.object({
	...person,
	title: Text,
	given: v.boolean(),
	day: Day,
	occasion: Occasion,
	from: orNull(Text),
	coGivers: v.optional(v.array(Text), [])
});
const DateArgs = v.object({
	...person,
	text: orNull(Text),
	day: v.string(),
	dateKind: v.picklist(['anniversary', 'custom'])
});
const Month = orNull(v.pipe(v.string(), v.regex(/^\d{4}-(0[1-9]|1[0-2])$/)));
const PlanArgs = v.object({ ...person, text: Text, day: Day, month: Month });
const MarkBoughtArgs = v.object({
	...person,
	giftId: Text,
	place: orNull(v.string()),
	value: orNull(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_VALUE)))
});
const TodoArgs = v.object({ ...person, text: Text, day: Day });
const BirthdayArgs = v.object({
	...person,
	day: orNull(v.string()),
	age: orNull(v.number())
});
const SchoolArgs = v.object({ ...person, text: Text });
const MarkGivenArgs = v.object({ ...person, giftId: Text, day: Day, occasion: Occasion });
const TickArgs = v.object({ ...person, todoId: Text });

const NOT_FITTING = { error: ARGUMENTS_NOT_FITTING };

interface Givers {
	/** Filed as a sorted gift files its giver (`commandOf`); null is the member. */
	giverId: string | null;
	/** The member giving together with others: the household gives, they beside it. */
	household: boolean;
	coGivers: { contactId: string }[];
}

/** Who gives a gift: the recipient or a repeat is no one more. */
function giversOf(personId: string, from: string | null, together: readonly string[]): Givers {
	const giverId = from !== null && from !== personId ? from : null;
	const others = [...new Set(together)].filter((id) => id !== personId && id !== giverId);
	return {
		giverId,
		household: giverId === null && others.length > 0,
		coGivers: others.map((contactId) => ({ contactId }))
	};
}

function withGivers(made: WriteCommand, givers: Givers): WriteCommand {
	if ('error' in made || made.command.type !== 'gift.add') return made;
	const { payload } = made.command;
	const giver = givers.household ? { household: true as const } : payload.giver;
	return {
		...made,
		command: { ...made.command, payload: { ...payload, giver, coGivers: givers.coGivers } }
	};
}

/** An item read the way *Sort it out* reads a proposal, onto the command a ticked one becomes. */
function proposedCommand(
	kind: ItemKind,
	personId: string,
	raw: Record<string, unknown>,
	frame: WriteFrame,
	giverId: string | null = null
): WriteCommand {
	const item = readItem({ ...raw, kind }, frame.today);
	if (!item) return NOT_FITTING;
	const proposal = {
		...item,
		key: '0',
		dated: null,
		person: { status: 'known' as const, id: personId },
		giver: giverId === null ? null : { status: 'known' as const, id: giverId },
		previous: null
	};
	return {
		personId,
		command: commandOf(proposal, personId, {
			id: frame.id,
			issuedAt: frame.issuedAt,
			visibility: WRITE_VISIBILITY
		})
	};
}

/** The command for a call to one of `WRITE_TOOLS`; undefined when no write tool has its name. */
export function writeCommandOf(
	call: Pick<ToolCall, 'name' | 'arguments'>,
	frame: WriteFrame
): WriteCommand | undefined {
	const { id, issuedAt, today } = frame;
	const read = <T extends v.GenericSchema>(schema: T) => v.safeParse(schema, call.arguments);
	switch (call.name) {
		case 'add_moment': {
			const args = read(MomentArgs);
			if (!args.success) return NOT_FITTING;
			const { personId, text, day } = args.output;
			return {
				personId,
				command: {
					id,
					issuedAt,
					type: 'moment.capture',
					payload: {
						body: text,
						entryDate: day ?? today,
						visibility: WRITE_VISIBILITY,
						newPeople: [],
						anchorId: personId
					}
				}
			};
		}
		case 'add_note': {
			const args = read(NoteArgs);
			if (!args.success) return NOT_FITTING;
			return proposedCommand('note', args.output.personId, { text: args.output.text }, frame);
		}
		case 'add_gift': {
			const args = read(GiftArgs);
			if (!args.success) return NOT_FITTING;
			const { personId, title, given, day, occasion, from, coGivers } = args.output;
			const givers = giversOf(personId, from, coGivers);
			const made = proposedCommand(
				'gift',
				personId,
				{ text: title, given, day, occasion },
				frame,
				givers.giverId
			);
			return withGivers(made, givers);
		}
		case 'add_date': {
			const args = read(DateArgs);
			if (!args.success) return NOT_FITTING;
			const { personId, text, day, dateKind } = args.output;
			if (dateKind === 'custom' && text === null) return NOT_FITTING;
			return proposedCommand('date', personId, { text: text ?? dateKind, day, dateKind }, frame);
		}
		case 'add_plan': {
			const args = read(PlanArgs);
			if (!args.success) return NOT_FITTING;
			const { personId, text, day, month } = args.output;
			return proposedCommand('plan', personId, { text, day, month }, frame);
		}
		case 'add_todo': {
			const args = read(TodoArgs);
			if (!args.success) return NOT_FITTING;
			const { personId, text, day } = args.output;
			return proposedCommand('todo', personId, { text, day }, frame);
		}
		case 'set_birthday': {
			const args = read(BirthdayArgs);
			if (!args.success) return NOT_FITTING;
			const { personId, day, age } = args.output;
			return proposedCommand('birthday', personId, { day, age }, frame);
		}
		case 'set_school': {
			const args = read(SchoolArgs);
			if (!args.success) return NOT_FITTING;
			return proposedCommand('school', args.output.personId, { text: args.output.text }, frame);
		}
		case 'mark_gift_given': {
			const args = read(MarkGivenArgs);
			if (!args.success) return NOT_FITTING;
			const { personId, giftId, day, occasion } = args.output;
			return {
				personId,
				command: {
					id,
					issuedAt,
					type: 'gift.markGiven',
					payload: { contactId: personId, giftId, givenOn: day ?? today, occasion }
				}
			};
		}
		case 'mark_gift_bought': {
			const args = read(MarkBoughtArgs);
			if (!args.success) return NOT_FITTING;
			const { personId, giftId, place, value } = args.output;
			return {
				personId,
				command: {
					id,
					issuedAt,
					type: 'gift.markBought',
					payload: {
						contactId: personId,
						giftId,
						bought: true,
						storedAt: place?.trim() || null,
						// Left out, the idea keeps the value it has.
						...(value === null ? {} : { value })
					}
				}
			};
		}
		case 'tick_todo': {
			const args = read(TickArgs);
			if (!args.success) return NOT_FITTING;
			const { personId, todoId } = args.output;
			return {
				personId,
				command: { id, issuedAt, type: 'todo.tick', payload: { contactId: personId, todoId } }
			};
		}
		default:
			return undefined;
	}
}
