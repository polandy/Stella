import { dayParts } from '../dates/calendar';
import { partialDateOfDay, type PartialDate } from '../dates/partial-date';
import type { SelectablePerson } from '../people/select';
import { quickDays } from '../when/quick-picks';
import type { When } from '../when/when';
import { isOpenGift, type GiftState } from './gifts';

// Assigning a piece from the stock (docs/dev/02 §2.25.17): the occasion chosen as the gift's when, and who already holds one; pure, shared by the sheet and the use-case.

/** What the sheet's *For which occasion?* offers; each person gets their own day of it. */
export const STOCK_OCCASIONS = ['birthday', 'christmas', 'now'] as const;

export type StockOccasion = (typeof STOCK_OCCASIONS)[number];

/** The when to store, and the day it falls on (null for *now*). */
export interface StockWhen {
	when: When | null;
	on: string | null;
}

/** The when an occasion comes to for someone born so: the next birthday as the age it brings (as that day when no year is known), the coming Christmas Eve, or now; null when they have no birthday to name. */
export function stockWhen(
	occasion: StockOccasion,
	birth: PartialDate | null,
	today: string
): StockWhen | null {
	if (occasion === 'now') return { when: null, on: null };
	const [next] = quickDays([occasion], birth, today);
	if (next === undefined) return null;
	if (occasion === 'christmas') return { when: { kind: 'on_date', on: next.on }, on: next.on };
	const born = birth === null ? null : dayParts(birth.value)?.year;
	return born
		? { when: { kind: 'at_age', age: Number(next.on.slice(0, 4)) - born }, on: next.on }
		: { when: { kind: 'on_date', on: next.on }, on: next.on };
}

/** The same for a listed person, by the birth date on record; nobody has no birthday. */
export function stockWhenOf(
	occasion: StockOccasion,
	person: Pick<SelectablePerson, 'recordedBirth'> | undefined,
	today: string
): StockWhen | null {
	const birth = person?.recordedBirth ? partialDateOfDay(person.recordedBirth) : null;
	return stockWhen(occasion, birth, today);
}

/** Of the people picked, those an occasion names no day for: a birthday nobody recorded. */
export function withoutOccasion<P extends Pick<SelectablePerson, 'recordedBirth'>>(
	occasion: StockOccasion,
	people: readonly P[],
	today: string
): P[] {
	return people.filter((person) => stockWhenOf(occasion, person, today) === null);
}

/** The people holding a piece of an item that is not given yet: a second would be a slip. */
export function holdersOf(pieces: readonly { contactId: string; state: GiftState }[]): string[] {
	return [...new Set(pieces.filter((piece) => isOpenGift(piece.state)).map((p) => p.contactId))];
}
