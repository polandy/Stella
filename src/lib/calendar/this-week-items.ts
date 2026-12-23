// Home's to-dos, dates and outings as the items `thisWeek` ranks (docs/dev/design/screens/home.md).

import { daysBetween } from '../dates/month';
import type { AheadItem } from './this-week';

export type HomeAhead<T, D, P, C> =
	| { kind: 'todo'; todo: T }
	| { kind: 'date'; date: D }
	| { kind: 'occasion'; christmas: C }
	| { kind: 'outing'; plan: P };

interface AheadDateSource {
	contactId: string;
	dateId: string | null;
	kind: string;
	date: string;
	daysUntil: number;
	giftIdeas: number;
	readyGifts: readonly string[];
}

interface AheadPlanSource {
	plan: { id: string };
	on: string;
}

interface AheadChristmasSource {
	daysUntil: number;
	ready: number;
	toBuy: number;
	nothing: number;
}

const giftOf = ({ readyGifts, giftIdeas }: AheadDateSource) =>
	readyGifts.length > 0 ? 'ready' : giftIdeas > 0 ? 'ideas' : 'none';

export function homeAheadItems<
	T extends { id: string; dueOn: string | null },
	D extends AheadDateSource,
	P extends AheadPlanSource,
	C extends AheadChristmasSource
>(
	todos: readonly { todo: T; done: boolean }[],
	upcoming: readonly D[],
	asking: readonly P[],
	coming: readonly P[],
	christmas: C | null,
	today: string
): AheadItem<HomeAhead<T, D, P, C>>[] {
	const occasion: AheadItem<HomeAhead<T, D, P, C>>[] =
		christmas === null
			? []
			: [
					{
						kind: 'occasion',
						key: 'christmas',
						days: christmas.daysUntil,
						occasion: {
							ready: christmas.ready,
							toBuy: christmas.toBuy,
							nothing: christmas.nothing
						},
						item: { kind: 'occasion', christmas }
					}
				];
	const outing = (plan: P): AheadItem<HomeAhead<T, D, P, C>> => ({
		kind: 'outing',
		key: `plan:${plan.plan.id}`,
		days: daysBetween(today, plan.on),
		item: { kind: 'outing', plan }
	});
	return [
		...todos
			.filter((row) => !row.done)
			.map(({ todo }): AheadItem<HomeAhead<T, D, P, C>> => ({
				kind: 'todo',
				key: `todo:${todo.id}`,
				days: todo.dueOn === null ? null : daysBetween(today, todo.dueOn),
				item: { kind: 'todo', todo }
			})),
		...upcoming.map((date): AheadItem<HomeAhead<T, D, P, C>> => ({
			kind: 'date',
			key: `date:${date.contactId}/${date.dateId ?? date.kind}/${date.date}`,
			days: date.daysUntil,
			gift: giftOf(date),
			item: { kind: 'date', date }
		})),
		...occasion,
		...asking.map((plan) => ({ ...outing(plan), asks: true })),
		...coming.map(outing)
	];
}

/** Whether *This week* has a card to stand. */
export function anyAhead(
	week: { dates: readonly unknown[]; outings: readonly unknown[]; christmas: unknown },
	asking: readonly unknown[],
	todos: readonly { todo: { dueOn: string | null } }[]
): boolean {
	return (
		week.dates.length > 0 ||
		week.outings.length > 0 ||
		week.christmas !== null ||
		asking.length > 0 ||
		todos.some((row) => row.todo.dueOn !== null)
	);
}
