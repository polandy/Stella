// Home's to-dos, dates and outings as the items `thisWeek` ranks (docs/dev/design/screens/home.md).

import { daysBetween } from '../dates/month';
import type { AheadItem } from './this-week';

export type HomeAhead<T, D, P> =
	{ kind: 'todo'; todo: T } | { kind: 'date'; date: D } | { kind: 'outing'; plan: P };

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

const giftOf = ({ readyGifts, giftIdeas }: AheadDateSource) =>
	readyGifts.length > 0 ? 'ready' : giftIdeas > 0 ? 'ideas' : 'none';

export function homeAheadItems<
	T extends { id: string; dueOn: string | null },
	D extends AheadDateSource,
	P extends AheadPlanSource
>(
	todos: readonly { todo: T; done: boolean }[],
	upcoming: readonly D[],
	asking: readonly P[],
	coming: readonly P[],
	today: string
): AheadItem<HomeAhead<T, D, P>>[] {
	const outing = (plan: P): AheadItem<HomeAhead<T, D, P>> => ({
		kind: 'outing',
		key: `plan:${plan.plan.id}`,
		days: daysBetween(today, plan.on),
		item: { kind: 'outing', plan }
	});
	return [
		...todos
			.filter((row) => !row.done)
			.map(({ todo }): AheadItem<HomeAhead<T, D, P>> => ({
				kind: 'todo',
				key: `todo:${todo.id}`,
				days: todo.dueOn === null ? null : daysBetween(today, todo.dueOn),
				item: { kind: 'todo', todo }
			})),
		...upcoming.map((date): AheadItem<HomeAhead<T, D, P>> => ({
			kind: 'date',
			key: `date:${date.contactId}/${date.dateId ?? date.kind}/${date.date}`,
			days: date.daysUntil,
			gift: giftOf(date),
			item: { kind: 'date', date }
		})),
		...asking.map((plan) => ({ ...outing(plan), asks: true })),
		...coming.map(outing)
	];
}
