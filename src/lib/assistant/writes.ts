import * as v from 'valibot';
import { ISO_DAY } from '../commands/payload-fields';
import { isRealCalendarDay } from '../dates/calendar';
import { IMPORTANT_DATE_KINDS } from '../dates/kinds';
import { GIFT_OCCASION_PRESETS, type GiftOccasionPreset } from '../gifts/gifts';
import { MAX_VALUE } from '../gifts/value';
import { MONTH_SHAPE } from '../when/when';
import { RELATIONS } from './reading';
import { readBirthday, readDay, withSchoolYear } from './person-facts';
import { ITEM_KINDS, type Item } from './proposals';
import { resolveWhen } from './when';

// What a client may propose over MCP, read and checked as data (docs/dev/02 §2.28.10), and one item read for *Sort it out*; the server works out the commands.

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

// --- The changes a client proposes (docs/dev/02 §2.28.10): ids and real days only, never words; a field it does not know refuses the change.

/** The most changes one proposal may hold: what one change set takes. */
export const MAX_PROPOSED_CHANGES = 30;

/** What a person added in the same proposal is called by the other changes: `new:<newKey>`. */
export const NEW_PERSON_PREFIX = 'new:';

const Text = v.pipe(v.string(), v.trim(), v.minLength(1));
const Id = Text;
/** A day the calendar has, `YYYY-MM-DD`. */
const Day = v.pipe(v.string(), v.regex(ISO_DAY), v.check(isRealCalendarDay));
/** A yearly day: `--MM-DD`, or `YYYY-MM-DD` when the year is known. */
const YearlyDay = v.pipe(
	v.string(),
	v.check((day) => readDay(day, true) !== null, 'Not a yearly day: --MM-DD or YYYY-MM-DD.')
);
const Month = v.pipe(v.string(), v.regex(MONTH_SHAPE));
const opt = <T extends v.GenericSchema>(schema: T) => v.optional(schema);

/** The fields each action takes besides `key`, `action` and `visibility`; an optional one may be left out. */
export const CHANGE_FIELDS = {
	moment_add: {
		personIds: v.pipe(v.array(Id), v.minLength(1)),
		text: Text,
		day: opt(Day)
	},
	note_add: { personId: Id, text: Text },
	school_set: { personId: Id, text: Text },
	birthday_set: {
		personId: Id,
		day: opt(YearlyDay),
		age: opt(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(150)))
	},
	person_died: { personId: Id, day: opt(Day) },
	person_archive: { personId: Id },
	person_restore: { personId: Id },
	gift_wish: { personId: Id, text: Text, otherId: opt(Id), coGiverIds: opt(v.array(Id)) },
	gift_given: {
		personId: Id,
		text: opt(Text),
		recordId: opt(Id),
		otherId: opt(Id),
		coGiverIds: opt(v.array(Id)),
		day: opt(Day),
		occasion: opt(v.picklist(GIFT_OCCASION_PRESETS))
	},
	gift_bought: {
		personId: Id,
		recordId: Id,
		place: opt(Text),
		value: opt(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_VALUE)))
	},
	todo_add: { personId: Id, text: Text, day: opt(Day) },
	outing_add: { personId: Id, text: Text, day: opt(Day), month: opt(Month) },
	yearly_date_add: {
		personId: Id,
		dateKind: v.picklist(['anniversary', 'custom']),
		day: YearlyDay,
		text: opt(Text)
	},
	todo_done: { personId: Id, recordId: Id },
	outing_done: { personId: Id, recordId: Id },
	gift_remove: { personId: Id, recordId: Id },
	todo_remove: { personId: Id, recordId: Id },
	outing_remove: { personId: Id, recordId: Id },
	note_remove: { personId: Id, recordId: Id },
	yearly_date_remove: { personId: Id, recordId: Id },
	rename: {
		personId: Id,
		firstName: opt(Text),
		lastName: opt(Text),
		nickname: opt(Text),
		formerName: opt(Text)
	},
	contact_set: {
		personId: Id,
		kind: v.picklist(['phone', 'email', 'address', 'url', 'social', 'custom', 'job']),
		text: opt(Text),
		label: opt(Text),
		recordId: opt(Id),
		scope: opt(v.picklist(['only', 'everyone'])),
		title: opt(Text),
		company: opt(Text)
	},
	contact_remove: { personId: Id, recordId: opt(Id), kind: opt(v.literal('job')) },
	relation_set: { personId: Id, otherId: Id, relation: v.picklist(RELATIONS) },
	relation_ended: { personId: Id, otherId: Id, day: opt(Day) },
	relation_remove: { personId: Id, otherId: Id },
	circle_join: { personId: Id, circleId: Id },
	circle_leave: { personId: Id, circleId: Id },
	tag_add: { personId: Id, tag: Text },
	tag_remove: { personId: Id, tag: Text },
	person_add: {
		newKey: v.pipe(Text, v.regex(/^[\w-]+$/)),
		firstName: opt(Text),
		lastName: opt(Text),
		nickname: opt(Text)
	}
} as const;

export type ChangeAction = keyof typeof CHANGE_FIELDS;
export const CHANGE_ACTIONS = Object.keys(CHANGE_FIELDS).filter((one): one is ChangeAction =>
	Object.hasOwn(CHANGE_FIELDS, one)
);

const Common = {
	key: Text,
	visibility: v.optional(v.picklist(['shared', 'private']), 'shared')
};

/** Which fields go together, beyond each field's own shape; the reason, or null when they fit. */
function together(change: ProposedChange): string | null {
	switch (change.action) {
		case 'birthday_set':
			return change.day === undefined && change.age === undefined ? 'needs day or age' : null;
		case 'gift_given': {
			const { text, recordId, otherId, coGiverIds } = change;
			if ((text === undefined) === (recordId === undefined)) return 'needs text or recordId';
			const givers = otherId !== undefined || coGiverIds !== undefined;
			return recordId !== undefined && givers ? 'otherId and coGiverIds go with text' : null;
		}
		case 'outing_add':
			return change.day !== undefined && change.month !== undefined ? 'day or month' : null;
		case 'yearly_date_add':
			return change.dateKind === 'custom' && change.text === undefined
				? 'a custom date needs text'
				: null;
		case 'rename':
			return [change.firstName, change.lastName, change.nickname, change.formerName].every(
				(part) => part === undefined
			)
				? 'names no part of the name'
				: null;
		case 'contact_set': {
			const { kind, text, title, company, scope, recordId } = change;
			if (kind === 'job') {
				if (text !== undefined || recordId !== undefined) return 'a job takes title and company';
				return title === undefined && company === undefined ? 'needs title or company' : null;
			}
			if (title !== undefined || company !== undefined) return 'title and company are a job’s';
			if (text === undefined) return 'needs text';
			return scope !== undefined && (kind !== 'address' || recordId === undefined)
				? 'scope is for a shared home’s address'
				: null;
		}
		case 'contact_remove':
			return (change.recordId === undefined) === (change.kind === undefined)
				? 'needs recordId or kind job'
				: null;
		case 'person_add':
			return [change.firstName, change.lastName, change.nickname].every((one) => one === undefined)
				? 'needs a name'
				: null;
		default:
			return null;
	}
}

const of = <A extends ChangeAction, E extends v.ObjectEntries>(action: A, entries: E) =>
	v.strictObject({ ...Common, action: v.literal(action), ...entries });

const ChangeSchema = v.variant('action', [
	of('moment_add', CHANGE_FIELDS.moment_add),
	of('note_add', CHANGE_FIELDS.note_add),
	of('school_set', CHANGE_FIELDS.school_set),
	of('birthday_set', CHANGE_FIELDS.birthday_set),
	of('person_died', CHANGE_FIELDS.person_died),
	of('person_archive', CHANGE_FIELDS.person_archive),
	of('person_restore', CHANGE_FIELDS.person_restore),
	of('gift_wish', CHANGE_FIELDS.gift_wish),
	of('gift_given', CHANGE_FIELDS.gift_given),
	of('gift_bought', CHANGE_FIELDS.gift_bought),
	of('todo_add', CHANGE_FIELDS.todo_add),
	of('outing_add', CHANGE_FIELDS.outing_add),
	of('yearly_date_add', CHANGE_FIELDS.yearly_date_add),
	of('todo_done', CHANGE_FIELDS.todo_done),
	of('outing_done', CHANGE_FIELDS.outing_done),
	of('gift_remove', CHANGE_FIELDS.gift_remove),
	of('todo_remove', CHANGE_FIELDS.todo_remove),
	of('outing_remove', CHANGE_FIELDS.outing_remove),
	of('note_remove', CHANGE_FIELDS.note_remove),
	of('yearly_date_remove', CHANGE_FIELDS.yearly_date_remove),
	of('rename', CHANGE_FIELDS.rename),
	of('contact_set', CHANGE_FIELDS.contact_set),
	of('contact_remove', CHANGE_FIELDS.contact_remove),
	of('relation_set', CHANGE_FIELDS.relation_set),
	of('relation_ended', CHANGE_FIELDS.relation_ended),
	of('relation_remove', CHANGE_FIELDS.relation_remove),
	of('circle_join', CHANGE_FIELDS.circle_join),
	of('circle_leave', CHANGE_FIELDS.circle_leave),
	of('tag_add', CHANGE_FIELDS.tag_add),
	of('tag_remove', CHANGE_FIELDS.tag_remove),
	of('person_add', CHANGE_FIELDS.person_add)
]);

/** One change as a client proposed it, its fields checked. */
export type ProposedChange = v.InferOutput<typeof ChangeSchema>;

const why = (issues: readonly v.BaseIssue<unknown>[]) => {
	const [first] = issues;
	const path = first?.path?.map((step) => String(step.key)).join('.');
	return path ? `${path}: ${first?.message}` : (first?.message ?? 'does not fit');
};

/** The changes of a proposal, or why it is refused, naming the change by its key. */
export function readChanges(raw: unknown): { changes: ProposedChange[] } | { error: string } {
	if (!Array.isArray(raw) || raw.length === 0)
		return { error: 'changes must be a list of 1 to 30 changes.' };
	if (raw.length > MAX_PROPOSED_CHANGES)
		return { error: `At most ${MAX_PROPOSED_CHANGES} changes go into one proposal.` };
	const changes: ProposedChange[] = [];
	for (const [index, one] of raw.entries()) {
		const key: unknown = typeof one === 'object' && one !== null ? Reflect.get(one, 'key') : null;
		const name = typeof key === 'string' && key.trim() ? key.trim() : `#${index + 1}`;
		const read = v.safeParse(ChangeSchema, one);
		if (!read.success) return { error: `Change ${name} does not fit: ${why(read.issues)}.` };
		const wrong = together(read.output);
		if (wrong) return { error: `Change ${name} does not fit: ${wrong}.` };
		if (changes.some((earlier) => earlier.key === read.output.key))
			return { error: `Change ${name}: the key is used twice.` };
		changes.push(read.output);
	}
	return { changes };
}
