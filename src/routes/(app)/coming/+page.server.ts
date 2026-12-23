import { todayFor } from '#lib/dates/today.js';
import { systemClock } from '#lib/server/clock.js';
import { dateRemindingActions } from '../_shared/date-reminding';
import { householdPlanActions } from '../_shared/household-plans';
import { householdTodoActions } from '../_shared/household-todos';
import type { Actions, PageServerLoad } from './$types';
import { readComing } from './coming-data';

export const load: PageServerLoad = ({ locals }) => readComing(locals, todayFor(systemClock));

export const actions = {
	...householdTodoActions('/coming'),
	...householdPlanActions('/coming'),
	...dateRemindingActions(() => '/coming')
} satisfies Actions;
