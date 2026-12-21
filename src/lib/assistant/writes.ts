import * as v from 'valibot';
import type { JsonCommand } from '../commands/commands';
import { ISO_DAY } from '../commands/payload-fields';
import { GIFT_OCCASION_PRESETS } from '../gifts/gifts';
import { MAX_VALUE } from '../gifts/value';
import { readAnswer, type ItemKind } from './answer';
import { commandOf } from './proposals';
import { ARGUMENTS_NOT_FITTING, type ToolCall } from './tools';

// A write tool's call read into the command the page sends for the same change (docs/dev/02 §2.28.10); the command still checks it all again.

/** What a written record is shared as: a client writes for the household, as the page does by default. */
export const WRITE_VISIBILITY = 'shared';

/** What a dated write answers when its day lies ahead. */
export const GIVEN_LATER_THAN_TODAY = 'A gift cannot be given later than today.';

/** The command's envelope and the member's today (`YYYY-MM-DD`), which a day left null means. */
export interface WriteFrame {
	id: string;
	issuedAt: number;
	today: string;
}

/** The command a write call becomes, with the person it writes on, or why it becomes none. */
export type WriteCommand = { command: JsonCommand; personId: string } | { error: string };

const Text = v.pipe(v.string(), v.trim(), v.minLength(1));
/** A day the calendar has: `readAnswer` would quietly drop one it has not, and a client asked for that one. */
function isCalendarDay(day: string): boolean {
	const [year = 0, month = 0, date = 0] = day.split('-').map(Number);
	const utc = new Date(Date.UTC(year, month - 1, date));
	return utc.getUTCMonth() === month - 1 && utc.getUTCDate() === date;
}
/** A nullable argument a client may also leave out, which reads as null. */
const orNull = <T extends v.GenericSchema>(schema: T) => v.optional(v.nullable(schema), null);
const Day = orNull(v.pipe(v.string(), v.regex(ISO_DAY), v.check(isCalendarDay)));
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
	const item = readAnswer({ items: [{ ...raw, kind, ref: personId }] }, frame.today)?.items[0];
	if (!item) return NOT_FITTING;
	const proposal = {
		...item,
		key: '0',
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
			if (given && day !== null && day > today) return { error: GIVEN_LATER_THAN_TODAY };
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
			if (day !== null && day > today) return { error: GIVEN_LATER_THAN_TODAY };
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
