// What Home lists under *This week*: one rule over the days handed in from today (docs/dev/design/screens/home.md).
// Plain data in, plain data out; the caller keeps its own objects, and nothing here reads a clock.

export type AheadKind = 'todo' | 'date' | 'occasion' | 'outing';

export interface AheadItem<T> {
	kind: AheadKind;
	/** Unique among the items. */
	key: string;
	/** Whole days from today to the item's day; negative: overdue or passed; 0: today; null: no day. */
	days: number | null;
	/** Dates only: a bought gift waits, only ideas, nothing. */
	gift?: 'ready' | 'ideas' | 'none';
	/** An outing whose day passed and that asks whether it happened. */
	asks?: boolean;
	/** Occasions only. */
	occasion?: { ready: number; toBuy: number; nothing: number };
	item: T;
}

export type Tone = 'bad' | 'warn' | 'ok' | null;

export interface AheadRow<T> extends AheadItem<T> {
	tone: Tone;
}

/** The order of kinds on one day. */
export const KIND_ORDER: Record<AheadKind, number> = { todo: 0, date: 1, occasion: 2, outing: 3 };

const isDue = <T>(item: AheadItem<T>): boolean => {
	const { kind, days } = item;
	if (kind === 'outing' && item.asks === true) return true;
	if (days === null) return false;
	if (kind === 'todo') return days <= 7;
	if (kind === 'outing') return days >= 0 && days <= 7;
	return days >= 0 && days <= 14;
};

// A day-less item that asks sorts after every dated one.
const byUrgency = <T>(a: AheadItem<T>, b: AheadItem<T>): number =>
	a.days !== b.days
		? (a.days ?? Infinity) - (b.days ?? Infinity)
		: KIND_ORDER[a.kind] - KIND_ORDER[b.kind];

const dateTone = (gift: AheadItem<unknown>['gift'], days: number | null): Tone => {
	if (gift === 'ready') return 'ok';
	if (days === null) return null;
	if (days === 0) return 'bad';
	if (days >= 1 && days <= 7) return 'warn';
	return null;
};

export const occasionTone = (occasion: AheadItem<unknown>['occasion']): Tone => {
	if (occasion === undefined) return null;
	const { ready, toBuy, nothing } = occasion;
	if (nothing > 2) return 'bad';
	if (nothing >= 1 || toBuy > 0) return 'warn';
	return ready > 0 ? 'ok' : null;
};

/** The colour a row is marked with, or null. */
export const toneOf = <T>(item: AheadItem<T>): Tone => {
	if (item.kind === 'todo') return item.days !== null && item.days < 0 ? 'bad' : null;
	if (item.kind === 'date') return dateTone(item.gift, item.days);
	if (item.kind === 'occasion') return occasionTone(item.occasion);
	return null;
};

/** The nearest item not due, with a day ahead; ties keep the kind order, then the input order. */
const nearestAhead = <T>(items: readonly AheadItem<T>[]): AheadItem<T> | null => {
	const ahead = items.filter((item) => !isDue(item) && item.days !== null && item.days > 0);
	return ahead.reduce<AheadItem<T> | null>(
		(best, item) => (best === null || byUrgency(item, best) < 0 ? item : best),
		null
	);
};

export function thisWeek<T>(
	items: readonly AheadItem<T>[],
	cap: number
): { rows: AheadRow<T>[]; due: number; next: AheadRow<T> | null } {
	if (!(cap >= 1)) throw new RangeError('cap must be at least 1');
	const withTone = (item: AheadItem<T>): AheadRow<T> => ({ ...item, tone: toneOf(item) });
	const dueItems = items.filter((item) => isDue(item)).sort(byUrgency);
	const next = nearestAhead(items);
	return {
		rows: dueItems.slice(0, cap).map(withTone),
		due: dueItems.length,
		next: next === null ? null : withTone(next)
	};
}
