import { dayParts } from '../dates/calendar';
import { addDays } from '../dates/month';
import type { SelectablePerson } from '../people/select';
import type { GiftState } from './gifts';
import { holdersOf, stockWhenOf, type StockOccasion } from './stock-assign';
import {
	FIT_DAYS,
	FIT_MOST,
	fitsPerson,
	peopleFor,
	rankedFor,
	type FitItem,
	type FitPerson
} from './stock-fit';

// The two shortlists a member sees (docs/dev/02 §2.25.17): the free items for a person, and the people with an occasion ahead for an item; pure, over `stock-fit`'s one rule.

export interface PickablePiece {
	contactId: string;
	contactName: string;
	state: GiftState;
}

/** A stock item as the reader is shown it. */
export interface PickableItem extends FitItem {
	count: number;
	storedAt: string | null;
	photoId: string | null;
	pieces: readonly PickablePiece[];
}

export type PickPerson = Pick<
	FitPerson,
	'id' | 'recordedBirth' | 'birthYearEstimate' | 'own' | 'gone'
>;

export interface PickOccasion {
	occasion: 'birthday' | 'christmas';
	on: string;
}

export type PickOf<I> = I & {
	/** When a gift of this title was given them already. */
	givenOn: string | null;
	/** Whether their age on the day is inside the item's ages. */
	fits: boolean;
};

export interface StockPick<I> {
	/** The occasion within 90 days, which the ages count on. */
	next: PickOccasion | null;
	/** What the quiet line names; null where there is none to show. */
	line: PickOccasion | null;
	/** The shortlist, then every other free item. */
	fitting: PickOf<I>[];
	others: PickOf<I>[];
	/** How many are offered in all. */
	count: number;
	/** Free items left out because they hold an open piece. */
	held: string[];
	/** Why nothing is offered; null while something is. */
	empty: 'noStock' | 'noneFree' | 'allHeld' | null;
}

const ANY_AGE = { ageFrom: null, ageTo: null };

/** Their birthday or Christmas within 90 days, whichever is sooner. */
function nextWithin(person: Omit<PickPerson, 'own'>, today: string): PickOccasion | null {
	const [fit] = peopleFor(ANY_AGE, [{ ...person, own: false, holds: false }], today);
	return fit ? { occasion: fit.occasion, on: fit.on } : null;
}

/** The free items for a person, out of those the reader sees; null for somebody who died or is archived. */
export function stockPick<I extends PickableItem>(
	items: readonly I[],
	person: PickPerson,
	given: readonly { title: string; givenOn: string | null }[],
	today: string
): StockPick<I> | null {
	if (person.gone) return null;
	const next = nextWithin(person, today);
	const on = next?.on ?? today;

	const free = items.filter((item) => item.free > 0);
	const holds = (item: I) => holdersOf(item.pieces).includes(person.id);
	const ranked = rankedFor(
		free.filter((item) => !holds(item)),
		given
	).map(({ item, givenOn }): PickOf<I> => ({
		...item,
		givenOn,
		fits: fitsPerson(item, person, on)
	}));
	const fitting = ranked.filter((item) => item.fits).slice(0, FIT_MOST);
	const others = ranked.filter((item) => !fitting.includes(item));
	const count = fitting.length + others.length;
	const held = free.filter(holds).map((item) => item.title);
	const nothing = items.length === 0 ? 'noStock' : held.length > 0 ? 'allHeld' : 'noneFree';

	return {
		next,
		line: !person.own && next && count > 0 ? next : null,
		fitting,
		others,
		count,
		held,
		empty: count > 0 ? null : nothing
	};
}

/** The occasion a sheet opened on a person starts with: the coming one, else their birthday where one is on record (a bare estimated year is none), else now. */
export function presetOccasion(
	next: PickOccasion | null,
	recordedBirth: string | null,
	today: string
): StockOccasion {
	if (next) return next.occasion;
	return stockWhenOf('birthday', { recordedBirth }, today) ? 'birthday' : 'now';
}

/** The occasion a suggestion is for: the one said while it lies within 90 days, else the one the sheet would start with. */
export function suggestedOccasion(
	person: Pick<PickPerson, 'id' | 'recordedBirth' | 'birthYearEstimate'>,
	said: StockOccasion | null,
	today: string
): { occasion: StockOccasion; on: string | null } {
	const on = said && stockWhenOf(said, person, today)?.on;
	if (said === 'now' || (said && on && on <= addDays(today, FIT_DAYS)))
		return { occasion: said, on: on ?? null };
	const occasion = presetOccasion(
		nextWithin({ ...person, gone: false }, today),
		person.recordedBirth,
		today
	);
	return { occasion, on: stockWhenOf(occasion, person, today)?.on ?? null };
}

/** The sheet's occasion after a tick: the first person ticked sets it, unless one was chosen by hand. */
export function occasionOnTick<O>(
	current: O,
	{ picked, chosenByHand }: { picked: number; chosenByHand: boolean },
	theirs: O
): O {
	return picked === 0 && !chosenByHand ? theirs : current;
}

export interface NearPerson<P> {
	person: P;
	occasion: PickOccasion['occasion'];
	on: string;
	/** The age a birthday brings, where the year is known. */
	turns: number | null;
}

/** The people with an occasion ahead whom an item could suit, soonest first. */
export function nearPeople<P extends SelectablePerson>(
	item: Pick<PickableItem, 'ageFrom' | 'ageTo' | 'pieces'>,
	people: readonly P[],
	{ selfContactId, departed }: { selfContactId: string | null; departed: readonly string[] },
	today: string
): NearPerson<P>[] {
	const holders = holdersOf(item.pieces);
	const candidates = people.map((person) => ({
		id: person.id,
		recordedBirth: person.recordedBirth ?? null,
		birthYearEstimate: person.birthYearEstimate ?? null,
		own: person.id === selfContactId,
		gone: departed.includes(person.id),
		holds: holders.includes(person.id),
		person
	}));
	return peopleFor(item, candidates, today).map(({ person: { person }, occasion, on }) => {
		const born = person.recordedBirth ? dayParts(person.recordedBirth)?.year : null;
		return {
			person,
			occasion,
			on,
			turns: occasion === 'birthday' && born ? Number(on.slice(0, 4)) - born : null
		};
	});
}
