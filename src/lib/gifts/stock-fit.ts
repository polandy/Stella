import { partialDateOfDay, type PartialDate } from '../dates/partial-date';
import { ageOn, withEstimate } from '../when/resolve';
import { addDays } from '../dates/month';
import { alreadyGiven } from './already-given';
import { STOCK_MAX_COUNT } from './stock';
import { stockWhen } from './stock-assign';

// Whom a stock item could suit, what from the stock suits somebody, and what a sentence says of a count (docs/dev/02 §2.28.14); pure, no model.

/** How far ahead an occasion counts, and how many are listed. */
export const FIT_DAYS = 90;
export const FIT_MOST = 8;
/** The most that reads as a count in words. */
const WORD_MOST = 12;

const NUMBER_WORDS: readonly (readonly string[])[] = [
	['ein', 'eine', 'einen', 'eins', 'a', 'an', 'one'],
	['zwei', 'two'],
	['drei', 'three'],
	['vier', 'four'],
	['fünf', 'five'],
	['sechs', 'six'],
	['sieben', 'seven'],
	['acht', 'eight'],
	['neun', 'nine'],
	['zehn', 'ten'],
	['elf', 'eleven'],
	['zwölf', 'twelve']
];

/** A leading number or number word as the count, the rest as the title; else one of the whole. */
export function countIn(text: string): { count: number; title: string } {
	const said = text.trim();
	const [, first = '', rest = ''] =
		/^(\p{L}+|\d+(?:\s*[x×](?=\s))?|\d+×)\s+(.+)$/u.exec(said) ?? [];
	const word = NUMBER_WORDS.findIndex((words) => words.includes(first.toLowerCase()));
	const digits = /^\d+/.exec(first)?.[0];
	const count = digits ? Number(digits) : word >= 0 && word < WORD_MOST ? word + 1 : 0;
	return count >= 1 && count <= STOCK_MAX_COUNT && rest
		? { count, title: rest.trim() }
		: { count: 1, title: said };
}

export interface FitPerson {
	id: string;
	recordedBirth: string | null;
	/** The estimate beside a day without a year, which an age counts from (ADR-152). */
	birthYearEstimate?: string | null;
	/** The reader's own person. */
	own: boolean;
	/** Departed or archived. */
	gone: boolean;
	/** Has an open piece of this item already. */
	holds: boolean;
}

export interface FitItem {
	id: string;
	title: string;
	ageFrom: number | null;
	ageTo: number | null;
	boughtOn: string | null;
	createdAt: number;
	free: number;
}

type Born = Pick<FitPerson, 'recordedBirth' | 'birthYearEstimate'>;

const birthOfDay = ({ recordedBirth, birthYearEstimate }: Born): PartialDate | null => {
	const day = recordedBirth ? partialDateOfDay(recordedBirth) : null;
	return day && withEstimate(day, birthYearEstimate);
};

/** An age nobody knows rules nothing out. */
function fitsAges(
	{ ageFrom, ageTo }: Pick<FitItem, 'ageFrom' | 'ageTo'>,
	birth: PartialDate | null,
	on: string
): boolean {
	const age = ageOn(birth, on);
	return age === null || ((ageFrom === null || age >= ageFrom) && (ageTo === null || age <= ageTo));
}

export interface PersonFit<P> {
	person: P;
	occasion: 'birthday' | 'christmas';
	on: string;
}

/** The people an item could suit, their coming occasion soonest first. */
export function peopleFor<P extends FitPerson>(
	item: Pick<FitItem, 'ageFrom' | 'ageTo'>,
	people: readonly P[],
	today: string,
	occasions: readonly PersonFit<P>['occasion'][] = ['birthday', 'christmas']
): PersonFit<P>[] {
	const last = addDays(today, FIT_DAYS);
	return people
		.flatMap((person): PersonFit<P>[] => {
			if (person.own || person.gone || person.holds) return [];
			const birth = birthOfDay(person);
			const next = occasions
				.flatMap((occasion) => {
					const on = stockWhen(occasion, birth, today)?.on;
					return on ? [{ occasion, on }] : [];
				})
				.filter(({ on }) => on <= last)
				.sort((a, b) => a.on.localeCompare(b.on))[0];
			return next && fitsAges(item, birth, next.on) ? [{ person, ...next }] : [];
		})
		.sort((a, b) => a.on.localeCompare(b.on))
		.slice(0, FIT_MOST);
}

export interface ItemFit<I> {
	item: I;
	/** When a gift of this title was given them already. */
	givenOn: string | null;
}

/** Whether an item's ages take somebody on a day. */
export function fitsPerson(
	item: Pick<FitItem, 'ageFrom' | 'ageTo'>,
	person: Born,
	on: string
): boolean {
	return fitsAges(item, birthOfDay(person), on);
}

/** The free items, those waiting longest first, those they had already last. */
export function rankedFor<I extends FitItem>(
	items: readonly I[],
	given: readonly { title: string; givenOn: string | null }[]
): ItemFit<I>[] {
	const records = given.map(({ title, givenOn }, index) => ({
		id: String(index),
		state: 'given' as const,
		title,
		givenOn,
		occasion: null,
		giver: { kind: 'none' as const }
	}));
	const waiting = (one: I) => one.boughtOn ?? new Date(one.createdAt).toISOString().slice(0, 10);
	return items
		.filter((one) => one.free > 0)
		.map((item) => ({ item, givenOn: alreadyGiven(item.title, records)?.givenOn ?? null }))
		.sort(
			(a, b) =>
				Number(a.givenOn !== null) - Number(b.givenOn !== null) ||
				waiting(a.item).localeCompare(waiting(b.item))
		);
}

/** The shortlist for somebody: the ranked items whose ages fit them. */
export function itemsFor<I extends FitItem>(
	person: Born,
	items: readonly I[],
	given: readonly { title: string; givenOn: string | null }[],
	today: string
): ItemFit<I>[] {
	return rankedFor(items, given)
		.filter(({ item }) => fitsPerson(item, person, today))
		.slice(0, FIT_MOST);
}
