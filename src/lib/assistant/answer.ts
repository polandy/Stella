import * as v from 'valibot';
import { IMPORTANT_DATE_KINDS, type ImportantDateKind } from '../dates/kinds';
import { GIFT_OCCASION_PRESETS, type GiftOccasionPreset } from '../gifts/gifts';
import { foldName } from '../immich/match';
import { birthdayFromAge, birthYearOfAge, withSchoolYear } from './person-facts';
import { MOMENT_PEOPLE_TOOL, PROPOSE_PREFIX, type ToolCall } from './tools';
import { MONTH_SHAPE } from '../when/when';
import { resolveWhen } from './when';

// Read without trusting it: a small model may drift, so each item is read alone and one that does not read is counted, not guessed (docs/dev/02 §2.28.2).

/** What the model may propose, each onto a command that already exists (§2.28.2). */
export const ITEM_KINDS = ['note', 'gift', 'todo', 'date', 'plan', 'birthday', 'school'] as const;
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
	/** A given gift's words of time as the text says them; its day is worked out from them (`datedGift`). */
	when: string | null;
	/** What a date is; set on a date only. */
	dateKind: ImportantDateKind | null;
	/** A gift already given, on `day`; every other item, and a wish, is false. */
	given: boolean;
	/** What a given gift was for, when the moment says; set on a given gift only. */
	occasion: GiftOccasionPreset | null;
	/** The age a birthday says the person is now. */
	age: number | null;
	/** A birthday's estimated birth year, set only when no day is said. */
	birthYear: string | null;
	/** Who gives a gift when the moment names someone other than the member; null otherwise. */
	giver: NamedPerson | null;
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
	age: v.optional(v.nullable(v.number()), null),
	// A giver that does not read is no reason to drop the gift, only the giver.
	from: v.optional(v.unknown(), null)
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

/** The oldest age read; beyond it the model misread something. */
const MAX_AGE = 150;

const ageOf = (raw: number | null): number | null =>
	raw !== null && Number.isInteger(raw) && raw >= 0 && raw <= MAX_AGE ? raw : null;

/** A birthday's day, an age with it dating the year; a full day wins over an age, a day later than today loses its year. */
function birthdayOf(base: AnswerItem, rawDay: string | null, rawAge: number | null, today: string) {
	const age = ageOf(rawAge);
	const read = dayOf(rawDay, true);
	const day = read && !read.startsWith('--') && read > today ? `--${read.slice(5)}` : read;
	if (day && !day.startsWith('--')) return { ...base, day, age };
	if (day) return { ...base, day: (age !== null && birthdayFromAge(day, age, today)) || day, age };
	const birthYear = age === null ? null : birthYearOfAge(age, today);
	return birthYear ? { ...base, age, birthYear } : null;
}

const occasionOf = (raw: string | null): GiftOccasionPreset | null =>
	GIFT_OCCASION_PRESETS.find((preset) => preset === raw?.trim()) ?? null;

/** A gift given: on the day a client says, a coming one too, else today until its words are resolved. */
function giftOf(
	base: AnswerItem,
	{ given, day, when, occasion }: v.InferOutput<typeof ItemShape>,
	today: string
): AnswerItem {
	if (!given) return base;
	const words = when?.trim() || null;
	return {
		...base,
		given: true,
		day: dayOf(day, false) ?? today,
		when: words,
		occasion: occasionOf(occasion) ?? resolveWhen(words, today, 'behind', null).occasion
	};
}

/** The member naming themselves as the giver, which is no giver to name. */
const MEMBER = /^(ich|wir|mir|uns|me|i|we|us)$/;

/** Folded with the spaces run together, so a mention handle (`@AnnaMuster`) is the whole name it writes. */
const runTogether = (name: string) => foldName(name).replaceAll(' ', '');

/** Whether the model named the same person twice: one ref, or one name. */
export const samePerson = (a: NamedPerson, b: NamedPerson) =>
	(a.ref !== null && a.ref === b.ref) ||
	(a.name !== '' && runTogether(a.name) === runTogether(b.name));

/** A gift's giver as the model named them; none when it is the gift's own person. */
function giverOf(raw: unknown, recipient: NamedPerson): NamedPerson | null {
	const read = v.safeParse(PersonShape, raw);
	if (!read.success) return null;
	const giver = { name: read.output.name?.trim() ?? '', ref: refOf(read.output.ref) };
	if (!giver.name && !giver.ref) return null;
	if (!giver.ref && MEMBER.test(foldName(giver.name))) return null;
	return samePerson(giver, recipient) ? null : giver;
}

/** One item, or null when it does not make a proposal. */
function itemOf(raw: unknown, today: string): AnswerItem | null {
	const read = v.safeParse(ItemShape, raw);
	if (!read.success) return null;
	const item = read.output;
	const name = item.name?.trim() ?? '';
	const ref = refOf(item.ref);
	if (!name && !ref) return null;
	// A birthday told as a date is the birthday's own kind.
	const kind = item.kind === 'date' && item.dateKind === 'birthday' ? 'birthday' : item.kind;
	if (!item.text && kind !== 'birthday') return null;
	const base: AnswerItem = {
		kind,
		name,
		ref,
		text: kind === 'birthday' ? '' : item.text,
		day: null,
		month: null,
		when: null,
		dateKind: null,
		given: false,
		occasion: null,
		age: null,
		birthYear: null,
		giver: null
	};
	switch (kind) {
		case 'gift':
			return {
				...giftOf(base, item, today),
				giver: giverOf(item.from, { name, ref })
			};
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
		case 'birthday':
			return birthdayOf(base, item.day, item.age, today);
		case 'school':
			return { ...base, text: withSchoolYear(item.text, today) };
		default:
			return base;
	}
}

/** Two items alike in everything are one: a pasted order lists each product twice. */
const sameItem = (a: AnswerItem, b: AnswerItem) =>
	a.kind === b.kind &&
	a.ref === b.ref &&
	foldName(a.name) === foldName(b.name) &&
	foldName(a.text) === foldName(b.text) &&
	a.day === b.day &&
	a.month === b.month &&
	foldName(a.when ?? '') === foldName(b.when ?? '') &&
	a.dateKind === b.dateKind &&
	a.given === b.given &&
	a.occasion === b.occasion &&
	a.age === b.age &&
	a.birthYear === b.birthYear &&
	(a.giver === null ? b.giver === null : b.giver !== null && samePerson(a.giver, b.giver));

/** The model's answer read into proposals, `today` (`YYYY-MM-DD`) dating a gift given until its words are resolved; null when it is not an answer at all. */
export function readAnswer(raw: unknown, today: string): ReadAnswer | null {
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
		const item = itemOf(entry, today);
		if (!item) unread++;
		else if (!items.some((seen) => sameItem(seen, item))) items.push(item);
	}
	return { people, items, unread };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** The propose calls a model made, as the answer `readAnswer` reads; a call to no propose tool, or with no arguments object, counts as an unread item. */
export function answerOfCalls(calls: readonly ToolCall[]): { people: unknown[]; items: unknown[] } {
	const people: unknown[] = [];
	const items: unknown[] = [];
	for (const call of calls) {
		const args = isObject(call.arguments) ? call.arguments : null;
		if (call.name === MOMENT_PEOPLE_TOOL) {
			if (Array.isArray(args?.people)) people.push(...args.people);
		} else if (call.name.startsWith(PROPOSE_PREFIX) && args) {
			items.push({ ...args, kind: call.name.slice(PROPOSE_PREFIX.length) });
		} else {
			items.push(null);
		}
	}
	return { people, items };
}
