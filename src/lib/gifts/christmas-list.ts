import { addDays } from '../dates/month';

// Who is on the household's Christmas list and where each stands (docs/dev/02 §2.25.18).

export type ListState = 'nothing' | 'toBuy' | 'ready';

export interface ChristmasPerson {
	contactId: string;
	state: ListState;
	ideas: number;
	bought: number;
}

export interface ChristmasInput {
	/** The coming 24 December, ISO. */
	eve: string;
	entries: readonly { contactId: string; onList: boolean }[];
	/** The open gifts filed under `eve`. */
	planned: readonly { contactId: string; state: 'idea' | 'bought' }[];
	/** Given gifts whose occasion is Christmas. */
	lastGiven: readonly { contactId: string; givenOn: string }[];
}

/** A Christmas gift given this long before the eve still puts a person on the list. */
export const LAST_GIVEN_DAYS = 400;

/** Nothing comes first, ready last. */
const STATE_ORDER: Record<ListState, number> = { nothing: 0, toBuy: 1, ready: 2 };

/** From this day of the Eve's year a Christmas gift given belongs to this Christmas, not the last. */
const thisChristmasFrom = (eve: string): string => `${eve.slice(0, 4)}-10-01`;

/** The titles given for this Christmas, and the newest title given for an earlier one. */
export function christmasGiven(
	eve: string,
	given: readonly { givenOn: string; title: string }[]
): { thisYear: string[]; lastYear: string | null } {
	const from = thisChristmasFrom(eve);
	const newestFirst = [...given].sort((a, b) => b.givenOn.localeCompare(a.givenOn));
	return {
		thisYear: newestFirst.filter((g) => g.givenOn >= from).map((g) => g.title),
		lastYear: newestFirst.find((g) => g.givenOn < from)?.title ?? null
	};
}

/** Nothing before to buy before ready, then by first name in the reader's language. */
export function sortChristmasRows<T extends { state: ListState; firstName: string }>(
	rows: readonly T[],
	locale: string
): T[] {
	return [...rows].sort(
		(a, b) =>
			STATE_ORDER[a.state] - STATE_ORDER[b.state] || a.firstName.localeCompare(b.firstName, locale)
	);
}

/** Everybody on the list, in no particular order: `sortChristmasRows` puts them in the card's. */
export function christmasPeople({
	eve,
	entries,
	planned,
	lastGiven
}: ChristmasInput): ChristmasPerson[] {
	const people = new Map<string, ChristmasPerson>();
	const add = (contactId: string) => {
		if (!people.has(contactId))
			people.set(contactId, { contactId, state: 'nothing', ideas: 0, bought: 0 });
	};
	for (const gift of planned) {
		add(gift.contactId);
		const person = people.get(gift.contactId)!;
		if (gift.state === 'bought') person.bought += 1;
		else person.ideas += 1;
	}
	const takenOff = new Set(entries.filter((e) => !e.onList).map((e) => e.contactId));
	for (const entry of entries) if (entry.onList) add(entry.contactId);
	const since = addDays(eve, -LAST_GIVEN_DAYS);
	const from = thisChristmasFrom(eve);
	for (const gift of lastGiven) {
		// A gift handed over for this Christmas counts as ready, taken off or not.
		if (gift.givenOn >= from) {
			add(gift.contactId);
			people.get(gift.contactId)!.bought += 1;
		} else if (gift.givenOn >= since && !takenOff.has(gift.contactId)) add(gift.contactId);
	}
	for (const person of people.values())
		person.state = person.bought > 0 ? 'ready' : person.ideas > 0 ? 'toBuy' : 'nothing';
	return [...people.values()];
}

export function christmasCounts(people: readonly Pick<ChristmasPerson, 'state'>[]): {
	ready: number;
	toBuy: number;
	nothing: number;
} {
	const count = (state: ListState) => people.filter((p) => p.state === state).length;
	return { ready: count('ready'), toBuy: count('toBuy'), nothing: count('nothing') };
}

/** What a person's entry was before a put-on or take-off: on, off, or none (listed by a gift, or not at all). */
export type EntryBefore = 'on' | 'off' | 'none';

export const entryBeforePutOn = (offIds: readonly string[], contactId: string): EntryBefore =>
	offIds.includes(contactId) ? 'off' : 'none';

export const entryBeforeTakeOff = (row: { byHand: boolean }): EntryBefore =>
	row.byHand ? 'on' : 'none';

/** The action that restores the entry a person had before. */
export const undoListAction = (before: EntryBefore) =>
	before === 'on' ? 'putOnList' : before === 'off' ? 'takeOffList' : 'clearListEntry';
