import { todayFor } from '#lib/dates/today.js';
import { systemClock } from '#lib/server/clock.js';
import { householdTodoActions, readHouseholdTodos } from '../_shared/household-todos';
import type { Actions, PageServerLoad } from './$types';

// Only ticking happens here; rewriting and removing stay on the person's card (docs/dev/02 §2.26.6).

export const load: PageServerLoad = async ({ locals }) => ({
	today: todayFor(systemClock),
	todos: await readHouseholdTodos(locals)
});

export const actions = householdTodoActions('/todos') satisfies Actions;
