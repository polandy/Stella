import * as v from 'valibot';
import { IMPORTANT_DATE_KINDS, type ImportantDateKind } from '../dates/kinds';
import { MONTH_SHAPE } from '../when/when';

/*
 * What the model answers to *Sort it out* (docs/dev/02 §2.28.2), read without trusting it. The
 * shape is asked for as structured output, but a small model may still drift: each item is read
 * on its own, and one that does not read is counted, not guessed at. Pure and client-safe.
 */

/** What the model may propose, each onto a command that already exists (§2.28.2). */
export const ITEM_KINDS = ['note', 'gift', 'todo', 'date', 'plan'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** A person as the model names them: the prompt's ref when it is sure, and the name it read. */
export interface NamedPerson {
	name: string;
	ref: string | null;
}

/** One proposal as read off the answer, before its person is settled. */
export interface AnswerItem extends NamedPerson {
	kind: ItemKind;
	text: string;
	/** `YYYY-MM-DD`; for a yearly date whose year is unknown, `--MM-DD`. */
	day: string | null;
	/** `YYYY-MM`, for an outing meant for a month. */
	month: string | null;
	/** What a date is; set on a date only. */
	dateKind: ImportantDateKind | null;
}

export interface ReadAnswer {
	/** Everyone the moment is about. */
	people: NamedPerson[];
	items: AnswerItem[];
	/** Items that did not read, so the member learns something was left out. */
	unread: number;
}

const nullableText = v.optional(v.nullable(v.string()), null);
const PersonShape = v.object({ name: nullableText, ref: nullableText });
const ItemShape = v.object({
	kind: v.picklist(ITEM_KINDS),
	name: nullableText,
	ref: nullableText,
	text: v.pipe(v.string(), v.trim(), v.minLength(1)),
	day: nullableText,
	month: nullableText,
	dateKind: v.optional(v.nullable(v.picklist(IMPORTANT_DATE_KINDS)), null)
});
const AnswerShape = v.object({
	people: v.optional(v.array(v.unknown()), []),
	items: v.optional(v.array(v.unknown()), [])
});

const FULL_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
/** `--MM-DD`; a small model often drops the dashes, which says the same. */
const YEARLESS_DAY = /^(?:--)?(\d{2})-(\d{2})$/;

/** Whether `y-m-d` is a day the calendar has; a yearless one is checked in a leap year. */
function isCalendarDay(year: number, month: number, day: number): boolean {
	const date = new Date(Date.UTC(year, month - 1, day));
	return date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** The day as written, or null when it is no day; `yearless` allows `--MM-DD` (or `MM-DD`). */
function dayOf(raw: string | null, yearless: boolean): string | null {
	const text = raw?.trim() ?? '';
	const full = FULL_DAY.exec(text);
	if (full) return isCalendarDay(+full[1], +full[2], +full[3]) ? text : null;
	const bare = yearless ? YEARLESS_DAY.exec(text) : null;
	return bare && isCalendarDay(2000, +bare[1], +bare[2]) ? `--${bare[1]}-${bare[2]}` : null;
}

const refOf = (raw: string | null) => raw?.trim() || null;

/** One item, or null when it does not make a proposal. */
function itemOf(raw: unknown): AnswerItem | null {
	const read = v.safeParse(ItemShape, raw);
	if (!read.success) return null;
	const item = read.output;
	const name = item.name?.trim() ?? '';
	const ref = refOf(item.ref);
	if (!name && !ref) return null;
	const base = {
		kind: item.kind,
		name,
		ref,
		text: item.text,
		day: null,
		month: null,
		dateKind: null
	};
	switch (item.kind) {
		case 'date': {
			// A date is its day; without one there is nothing to save.
			const day = dayOf(item.day, true);
			return day ? { ...base, day, dateKind: item.dateKind ?? 'custom' } : null;
		}
		case 'todo':
			return { ...base, day: dayOf(item.day, false) };
		case 'plan': {
			const day = dayOf(item.day, false);
			const month = item.month?.trim() ?? '';
			return { ...base, day, month: !day && MONTH_SHAPE.test(month) ? month : null };
		}
		default:
			return base;
	}
}

/** The model's answer read into proposals; null when it is not an answer at all. */
export function readAnswer(raw: unknown): ReadAnswer | null {
	// Valibot reads a list as an object with none of the keys; an answer is never a list.
	const answer = Array.isArray(raw) ? null : v.safeParse(AnswerShape, raw);
	if (!answer?.success) return null;
	const people: NamedPerson[] = [];
	for (const entry of answer.output.people) {
		const person = v.safeParse(PersonShape, entry);
		if (!person.success) continue;
		const name = person.output.name?.trim() ?? '';
		const ref = refOf(person.output.ref);
		if (name || ref) people.push({ name, ref });
	}
	const items: AnswerItem[] = [];
	let unread = 0;
	for (const entry of answer.output.items) {
		const item = itemOf(entry);
		if (item) items.push(item);
		else unread++;
	}
	return { people, items, unread };
}
