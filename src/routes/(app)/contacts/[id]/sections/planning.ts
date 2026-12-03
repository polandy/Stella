import { orderOpenTodos } from '#lib/todos/todos.js';
import { todayFor } from '#lib/dates/today.js';
import { systemClock } from '#lib/server/clock.js';
import { planView, todoView } from '../person-view';
import type { SectionInput } from './input';

/** Outings (docs/dev/02 §2.27) and to-dos (§2.26) for them. */
export function planningSection({ read, ctx }: SectionInput) {
	return {
		plans: read.plans.map((plan) => planView(plan, ctx)),
		// What is still to do for them: open ones, those with a day first.
		todos: orderOpenTodos(read.todos).map((todo) => todoView(todo, ctx)),
		// The household's day, which the card's *overdue* and *by Fri, 6 Nov* are read against.
		today: todayFor(systemClock)
	};
}
