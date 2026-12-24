// What a person's page lists under *Next with …* (docs/dev/design/screens/person.md).
// Plain data in, plain data out; nothing here reads a clock.

import type { PartialDate } from '../dates/partial-date';
import { daysBetween } from '../dates/month';
import { homePlans, type HomePlan } from '../plans/home';
import { urgencyDay } from './urgency-day';
import { KIND_ORDER, type AheadItem } from './this-week';

/** How far ahead a date is still *next*. */
export const PERSON_DATE_DAYS = 60;

const isAhead = <T>({ kind, days, asks }: AheadItem<T>): boolean => {
	if (kind === 'occasion' || days === null) return false;
	if (kind === 'todo') return true;
	if (kind === 'date') return days >= 0 && days <= PERSON_DATE_DAYS;
	return days >= 0 || asks === true;
};

/** The most pressing first; ties keep the kind order, then the input order. */
export function personAhead<T>(
	items: readonly AheadItem<T>[],
	cap: number
): { rows: AheadItem<T>[]; more: number } {
	const ahead = items
		.filter((item) => isAhead(item))
		.sort((a, b) => a.days! - b.days! || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
	return { rows: ahead.slice(0, cap), more: Math.max(ahead.length - cap, 0) };
}

export type PersonAhead<T, D, P> =
	| { kind: 'todo'; todo: T; done: boolean }
	| { kind: 'date'; date: D }
	| { kind: 'outing'; plan: P; on: string; approximate: boolean };

interface DateSource {
	dateId: string | null;
	kind: string;
	date: string;
	daysUntil: number;
	giftIdeas: number;
	readyGifts: readonly string[];
}

type PlanSource = Omit<HomePlan, 'contactId' | 'birth'>;

/** The person page's to-dos, dates and outings as the items `personAhead` ranks. */
export function personAheadItems<
	T extends { id: string; dueOn: string | null },
	D extends DateSource,
	P extends PlanSource
>(input: {
	todos: readonly { todo: T; done: boolean }[];
	dates: readonly D[];
	plans: readonly P[];
	contactId: string;
	birth: PartialDate | null;
	today: string;
}): AheadItem<PersonAhead<T, D, P>>[] {
	const { todos, dates, plans, contactId, birth, today } = input;
	const placed = homePlans(
		plans.map((plan) => ({ ...plan, contactId, birth, source: plan })),
		new Set(),
		today
	);
	const outing = (
		{ plan, on, approximate }: (typeof placed.every)[number],
		day: string
	): AheadItem<PersonAhead<T, D, P>> => ({
		kind: 'outing',
		key: `plan:${plan.id}`,
		days: daysBetween(today, day),
		item: { kind: 'outing', plan: plan.source, on, approximate }
	});
	return [
		...todos.map(({ todo, done }): AheadItem<PersonAhead<T, D, P>> => ({
			kind: 'todo',
			key: `todo:${todo.id}`,
			days: todo.dueOn === null ? null : daysBetween(today, todo.dueOn),
			item: { kind: 'todo', todo, done }
		})),
		...dates.map((date): AheadItem<PersonAhead<T, D, P>> => ({
			kind: 'date',
			key: `date:${date.dateId ?? date.kind}/${date.date}`,
			days: date.daysUntil,
			gift: date.readyGifts.length > 0 ? 'ready' : date.giftIdeas > 0 ? 'ideas' : 'none',
			item: { kind: 'date', date }
		})),
		...placed.asking.map((row) => ({ ...outing(row, row.on), asks: true })),
		...placed.every.map((row) => outing(row, urgencyDay(row.plan.when!, row, today)))
	];
}
