import * as v from 'valibot';
import { IMPORTANT_DATE_KINDS } from '../dates/kinds';
import { GIFT_OCCASION_PRESETS, type GiftOccasionPreset } from '../gifts/gifts';
import { MONTH_SHAPE } from '../when/when';
import { readBirthday, readDay, withSchoolYear } from './person-facts';
import { ITEM_KINDS, type Item } from './proposals';
import { resolveWhen } from './when';

// --- One item, for *Sort it out* (docs/dev/02 §2.28.2): one that does not read is refused, not guessed.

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
